#!/usr/bin/env python3
"""
GitHub 组织管理员安全基线只读审计脚本（跨平台 UTF-8，无副作用）。

用法:
  python audit_github_orgs.py                  # 审计当前账号作为 admin 的全部组织（摘要级）
  python audit_github_orgs.py --deep           # 审计全部 admin 组织 + 逐私有仓穿透协作者矩阵
  python audit_github_orgs.py --org <ORG> --deep  # 仅深度审计指定组织
  python audit_github_orgs.py --json           # 输出结构化 JSON
  python audit_github_orgs.py --strict         # 若存在 P0 或 P1 风险则返回退出码 1

退出码:
  0 = 无 P0 风险（--strict 下要求无 P0 且无 P1）
  1 = 发现未达标风险项
  2 = gh CLI 未登录或缺少必要权限
"""

import argparse
import concurrent.futures
import json
import subprocess
import sys
from typing import Any, Dict, List, Tuple


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def run_gh_api(endpoint: str) -> Tuple[int, Any, str]:
    cmd = ["gh", "api", endpoint]
    proc = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        return proc.returncode, None, proc.stderr.strip()
    try:
        return 0, json.loads(proc.stdout), ""
    except json.JSONDecodeError as exc:
        return 1, None, f"JSON parse error: {exc}"


def get_current_user() -> str:
    code, data, err = run_gh_api("user")
    if code != 0 or not isinstance(data, dict):
        print(f"[ERROR] 无法获取当前 gh 登录账号，请先运行 `gh auth status`：{err}", file=sys.stderr)
        sys.exit(2)
    return data.get("login", "")


def list_admin_orgs() -> List[str]:
    code, data, err = run_gh_api("user/memberships/orgs?per_page=100")
    if code != 0 or not isinstance(data, list):
        print(f"[ERROR] 无法列出组织成员关系（需要 read:org 权限）：{err}", file=sys.stderr)
        sys.exit(2)
    orgs = []
    for item in data:
        if item.get("role") == "admin" and item.get("state") == "active":
            orgs.append(item["organization"]["login"])
    return sorted(orgs, key=str.lower)


def is_enterprise_plan(org_data: Dict[str, Any]) -> bool:
    plan_name = ((org_data.get("plan") or {}).get("name") or "").lower()
    return any(k in plan_name for k in ("enterprise", "business_plus"))


def evaluate_org_flags(org_data: Dict[str, Any]) -> Tuple[List[Dict[str, str]], List[Dict[str, str]], List[Dict[str, str]], List[str]]:
    p0: List[Dict[str, str]] = []
    p1: List[Dict[str, str]] = []
    p2: List[Dict[str, str]] = []
    notes: List[str] = []

    def check(bucket, field, actual, expected, fix_way, desc):
        if actual != expected:
            bucket.append({
                "field": field,
                "actual": str(actual),
                "expected": str(expected),
                "fix": fix_way,
                "desc": desc,
            })

    check(p0, "default_repository_permission", org_data.get("default_repository_permission"), "none",
          "API", "新加入 Member 会自动获得全部私有仓访问权限")
    check(p0, "members_can_fork_private_repositories", org_data.get("members_can_fork_private_repositories"), False,
          "API", "成员可将私有仓 Fork 到个人账号")
    check(p0, "members_can_change_repo_visibility", org_data.get("members_can_change_repo_visibility"), False,
          "Web", "单仓 Admin 可将私有仓改为公开")
    check(p0, "members_can_delete_repositories", org_data.get("members_can_delete_repositories"), False,
          "Web", "单仓 Admin 可删除或转移仓库")

    check(p1, "members_can_create_repositories", org_data.get("members_can_create_repositories"), False,
          "API", "普通成员可在组织下自行创建仓库")
    if is_enterprise_plan(org_data):
        check(p1, "members_can_invite_outside_collaborators", org_data.get("members_can_invite_outside_collaborators"), False,
              "Web", "单仓 Admin 可私自邀请外部协作者")
    elif org_data.get("members_can_invite_outside_collaborators") is not False:
        plan_name = ((org_data.get("plan") or {}).get("name") or "unknown")
        notes.append(
            f"当前套餐为 {plan_name}，GitHub 仅 Enterprise 套餐提供关闭 members_can_invite_outside_collaborators 的开关；"
            "等效防线：严禁给非 Owner 成员授予私有仓单仓 admin 权限（用 --deep 核查）"
        )
    check(p1, "members_can_create_teams", org_data.get("members_can_create_teams"), False,
          "Web", "普通成员可自行创建 Team")

    check(p2, "two_factor_requirement_enabled", org_data.get("two_factor_requirement_enabled"), True,
          "Web(需先确认全员已开2FA)", "未强制开启组织级双因素认证")

    return p0, p1, p2, notes


def audit_teams(org_name: str, deep: bool) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    teams_info: List[Dict[str, Any]] = []
    findings: List[Dict[str, str]] = []
    _, teams_raw, _ = run_gh_api(f"orgs/{org_name}/teams?per_page=100")
    for t in (teams_raw or []):
        slug = t["slug"]
        privacy = t.get("privacy")
        t_entry: Dict[str, Any] = {
            "slug": slug,
            "privacy": privacy,
            "permission": t.get("permission"),
        }
        if deep:
            _, tm, _ = run_gh_api(f"orgs/{org_name}/teams/{slug}/members?per_page=100")
            _, ti, _ = run_gh_api(f"orgs/{org_name}/teams/{slug}/invitations?per_page=100")
            _, tr, _ = run_gh_api(f"orgs/{org_name}/teams/{slug}/repos?per_page=100")
            t_entry["members"] = [x["login"] for x in (tm or [])]
            t_entry["pending_invitations"] = [x.get("login") or x.get("email") for x in (ti or [])]
            t_entry["repos"] = [
                {"name": r["name"], "private": r.get("private"), "role": r.get("role_name")}
                for r in (tr or [])
            ]
        # Flag external/collab teams that are not secret
        if privacy != "secret" and any(k in slug.lower() for k in ("collab", "ext", "partner", "guest", "vendor")):
            findings.append({
                "field": f"team:{slug}.privacy",
                "actual": str(privacy),
                "expected": "secret",
                "fix": "API",
                "desc": f"外部合作组 {slug} 未设为 secret（其他成员可见）",
            })
        teams_info.append(t_entry)
    return teams_info, findings


def audit_private_repos(org_name: str, admins: List[str]) -> Tuple[List[Dict[str, Any]], List[Dict[str, str]]]:
    matrix: List[Dict[str, Any]] = []
    findings: List[Dict[str, str]] = []
    _, priv_repos, _ = run_gh_api(f"orgs/{org_name}/repos?type=private&per_page=100")
    for r in (priv_repos or []):
        rname = r["name"]
        _, collabs, _ = run_gh_api(f"repos/{org_name}/{rname}/collaborators?affiliation=all&per_page=100")
        _, rteams, _ = run_gh_api(f"repos/{org_name}/{rname}/teams?per_page=100")
        c_list = [{"login": c["login"], "role": c.get("role_name")} for c in (collabs or [])]
        t_list = [{"slug": rt["slug"], "permission": rt.get("permission")} for rt in (rteams or [])]
        matrix.append({
            "repo": rname,
            "collaborators": c_list,
            "teams": t_list,
        })
        # Highlight any non-org-admin who has admin on a private repo
        for c in c_list:
            if c["login"] not in admins and c["role"] == "admin":
                findings.append({
                    "field": f"repo:{rname}.collaborator:{c['login']}",
                    "actual": "admin",
                    "expected": "push/pull 或移除",
                    "fix": "API",
                    "desc": f"非组织 Owner 成员 {c['login']} 拥有私有仓 {rname} 的单仓 admin 权限",
                })
    return matrix, findings


def audit_single_org(org_name: str, deep: bool) -> Dict[str, Any]:
    code, org_data, err = run_gh_api(f"orgs/{org_name}")
    if code != 0 or not isinstance(org_data, dict):
        return {"org": org_name, "error": err or "failed to fetch org"}

    p0, p1, p2, plan_notes = evaluate_org_flags(org_data)

    # Fetch basic counts: admins, members, outside collaborators, invitations
    _, admins_raw, _ = run_gh_api(f"orgs/{org_name}/members?role=admin&per_page=100")
    _, members_raw, _ = run_gh_api(f"orgs/{org_name}/members?role=member&per_page=100")
    _, outside_raw, _ = run_gh_api(f"orgs/{org_name}/outside_collaborators?per_page=100")
    _, invites_raw, _ = run_gh_api(f"orgs/{org_name}/invitations?per_page=100")

    admins = [m["login"] for m in (admins_raw or [])]
    members = [m["login"] for m in (members_raw or [])]
    outside = [o["login"] for o in (outside_raw or [])]
    invites = [{"login": i.get("login"), "email": i.get("email"), "role": i.get("role")} for i in (invites_raw or [])]

    teams_info, team_findings = audit_teams(org_name, deep)
    p1.extend(team_findings)

    private_repos_matrix: List[Dict[str, Any]] = []
    if deep:
        private_repos_matrix, repo_findings = audit_private_repos(org_name, admins)
        p0.extend(repo_findings)

    return {
        "org": org_name,
        "plan": (org_data.get("plan") or {}).get("name", "unknown"),
        "public_repos": org_data.get("public_repos", 0),
        "private_repos": org_data.get("total_private_repos", org_data.get("owned_private_repos", 0)),
        "admins": admins,
        "members": members,
        "outside_collaborators": outside,
        "pending_invitations": invites,
        "teams": teams_info,
        "p0": p0,
        "p1": p1,
        "p2": p2,
        "plan_notes": plan_notes,
        "private_repos_matrix": private_repos_matrix,
        "settings_url": f"https://github.com/organizations/{org_name}/settings/member_privileges",
    }


def print_human_report(current_user: str, results: List[Dict[str, Any]], deep: bool) -> None:
    print(f"=== GitHub 组织安全基线审计报告（登录账号: {current_user}，共 {len(results)} 个自管组织）===\n")
    print(f"{'组织名':36s} | {'私仓':>4s} | {'公仓':>4s} | {'成员':>4s} | {'外协':>4s} | {'P0':>3s} | {'P1':>3s} | {'P2':>3s} | 状态")
    print("-" * 100)
    for r in results:
        if "error" in r:
            print(f"{r['org']:36s} | ERROR: {r['error']}")
            continue
        p0n, p1n, p2n = len(r["p0"]), len(r["p1"]), len(r["p2"])
        status = "PASS" if p0n == 0 and p1n == 0 else ("P0-FAIL" if p0n > 0 else "P1-WARN")
        m_cnt = len(r["admins"]) + len(r["members"])
        o_cnt = len(r["outside_collaborators"])
        print(f"{r['org']:36s} | {r['private_repos']:4d} | {r['public_repos']:4d} | {m_cnt:4d} | {o_cnt:4d} | {p0n:3d} | {p1n:3d} | {p2n:3d} | {status}")

    print("\n=== 风险明细 ===")
    for r in results:
        if "error" in r:
            continue
        if not r["p0"] and not r["p1"] and not deep:
            continue
        print(f"\n[{r['org']}]  (plan={r.get('plan', 'unknown')}, 私仓={r['private_repos']}, Admins={r['admins']}, Members={r['members']}, Outside={r['outside_collaborators']}, Pending={len(r['pending_invitations'])})")
        for sev, key in (("P0", "p0"), ("P1", "p1"), ("P2", "p2")):
            for item in r[key]:
                print(f"  - [{sev}][{item['fix']}] {item['field']} = {item['actual']} (期望: {item['expected']}) — {item['desc']}")
        for note in r.get("plan_notes") or []:
            print(f"  - [INFO][Plan限制] {note}")
        if r["teams"]:
            print("  Teams:")
            for t in r["teams"]:
                if deep:
                    print(f"    * {t['slug']} (privacy={t['privacy']}, members={t.get('members')}, pending={t.get('pending_invitations')}, repos={t.get('repos')})")
                else:
                    print(f"    * {t['slug']} (privacy={t['privacy']})")
        if deep and r["private_repos_matrix"]:
            print("  私有仓逐仓权限矩阵:")
            for pm in r["private_repos_matrix"]:
                c_str = ", ".join(f"{c['login']}({c['role']})" for c in pm["collaborators"])
                t_str = ", ".join(f"{t['slug']}({t['permission']})" for t in pm["teams"]) or "无"
                print(f"    * {pm['repo']:32s} | 人员: {c_str} | Team: {t_str}")
        if any(x["fix"] == "Web" for x in r["p0"] + r["p1"]):
            print(f"  网页加固入口: {r['settings_url']}")


def main() -> None:
    parser = argparse.ArgumentParser(description="GitHub 组织管理员安全基线只读审计工具")
    parser.add_argument("--org", help="仅审计指定组织（默认扫描当前账号所有 admin 组织）")
    parser.add_argument("--deep", action="store_true", help="开启逐私有仓协作者与 Team 穿透审计")
    parser.add_argument("--json", action="store_true", dest="as_json", help="输出原始 JSON")
    parser.add_argument("--strict", action="store_true", help="存在 P0 或 P1 即返回退出码 1（默认仅 P0 返回 1）")
    args = parser.parse_args()

    current_user = get_current_user()
    orgs = [args.org] if args.org else list_admin_orgs()
    if not orgs:
        print("当前账号下未发现担任 admin 的 GitHub 组织。")
        sys.exit(0)

    max_workers = min(6, max(1, len(orgs)))
    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as ex:
        results = list(ex.map(lambda o: audit_single_org(o, deep=args.deep), orgs))

    if args.as_json:
        print(json.dumps({"user": current_user, "orgs": results}, ensure_ascii=False, indent=2))
    else:
        print_human_report(current_user, results, deep=args.deep)

    has_p0 = any(len(r.get("p0", [])) > 0 for r in results if "error" not in r)
    has_p1 = any(len(r.get("p1", [])) > 0 for r in results if "error" not in r)
    if has_p0 or (args.strict and has_p1):
        sys.exit(1)
    sys.exit(0)


if __name__ == "__main__":
    main()
