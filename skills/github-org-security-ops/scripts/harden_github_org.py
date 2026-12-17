#!/usr/bin/env python3
"""
GitHub 组织基线安全加固脚本（默认 --dry-run 只预览，传入 --apply 才正式执行）。

用法:
  python harden_github_org.py --org <ORG>                              # 干跑预览
  python harden_github_org.py --org <ORG> --apply                      # 正式加固 API 可控基线项
  python harden_github_org.py --org <ORG> --team collaborators-x --apply  # 同时创建或加固 secret 外部合作 Team
"""

import argparse
import json
import subprocess
import sys


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


API_HARDEN_PAYLOAD = {
    "default_repository_permission": "none",
    "members_can_create_repositories": False,
    "members_can_create_public_repositories": False,
    "members_can_create_private_repositories": False,
    "members_can_fork_private_repositories": False,
}


def run_cmd(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def check_admin_org_scope():
    proc = run_cmd(["gh", "auth", "status"])
    text = proc.stdout + "\n" + proc.stderr
    if "admin:org" not in text:
        print("[WARN] 当前 gh token 未检测到 `admin:org` scope，写入操作可能报 403。")
        print("       请先执行: gh auth refresh -s admin:org")
        return False
    return True


def main():
    parser = argparse.ArgumentParser(description="GitHub 组织安全基线加固脚本（默认 dry-run）")
    parser.add_argument("--org", required=True, help="目标 GitHub Organization 名称")
    parser.add_argument("--team", help="可选：创建或加固为 secret 的外部合作 Team slug")
    parser.add_argument("--team-desc", default="External collaborators (scoped private repos only)", help="Team 描述")
    parser.add_argument("--apply", action="store_true", help="真正执行修改（不传则仅预览）")
    args = parser.parse_args()

    proc = run_cmd(["gh", "api", f"orgs/{args.org}"])
    if proc.returncode != 0:
        print(f"[ERROR] 无法读取组织 {args.org}: {proc.stderr.strip()}", file=sys.stderr)
        sys.exit(2)
    org_data = json.loads(proc.stdout)

    plan_name = ((org_data.get("plan") or {}).get("name") or "unknown")
    is_enterprise = any(k in plan_name.lower() for k in ("enterprise", "business_plus"))
    print(f"=== 组织安全基线加固 ({'APPLY' if args.apply else 'DRY-RUN'}) : {args.org} (plan={plan_name}) ===")
    diffs = []
    for k, target in API_HARDEN_PAYLOAD.items():
        cur = org_data.get(k)
        mark = "OK" if cur == target else "CHANGE"
        print(f"  [{mark:6s}] {k}: {cur} -> {target}")
        if cur != target:
            diffs.append(k)

    web_only = [
        ("members_can_change_repo_visibility", False, "Allow members to change repository visibilities", False),
        ("members_can_delete_repositories", False, "Allow members to delete or transfer repositories", False),
        ("members_can_create_teams", False, "Allow members to create teams", False),
        ("members_can_invite_outside_collaborators", False, "Allow repository administrators to invite outside collaborators (仅 Enterprise 套餐可见)", True),
    ]
    print("\n--- 需在网页端手动确认/取消勾选的项（GitHub API 为只读字段）---")
    pending_web = 0
    for k, target, label, ent_only in web_only:
        cur = org_data.get(k)
        if ent_only and not is_enterprise:
            print(f"  [{'N/A(Enterprise)':16s}] {k}={cur}  ({label}；Free/Team 用【不授非 Owner 单仓 admin】等效防线)")
            continue
        status = "OK" if cur == target else "NEED_WEB_UNCHECK"
        if cur != target:
            pending_web += 1
        print(f"  [{status:16s}] {k}={cur}  ({label})")
    if pending_web:
        print(f"  网页直达: https://github.com/organizations/{args.org}/settings/member_privileges")

    if args.team:
        t_proc = run_cmd(["gh", "api", f"orgs/{args.org}/teams/{args.team}"])
        if t_proc.returncode == 0:
            t_data = json.loads(t_proc.stdout)
            print(f"\n--- Team 已存在: {args.team} (privacy={t_data.get('privacy')}) -> 将确保 privacy=secret ---")
            team_exists = True
        else:
            print(f"\n--- Team 不存在: {args.team} -> 将创建为 privacy=secret ---")
            team_exists = False
    else:
        team_exists = None

    if not args.apply:
        print("\n[DRY-RUN] 未做任何线上修改。确认后请加 `--apply` 执行。")
        sys.exit(0)

    check_admin_org_scope()

    if diffs:
        p = subprocess.run(
            ["gh", "api", "-X", "PATCH", f"orgs/{args.org}", "--input", "-"],
            input=json.dumps(API_HARDEN_PAYLOAD),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        if p.returncode != 0:
            print(f"[ERROR] PATCH orgs/{args.org} 失败: {p.stderr.strip()}", file=sys.stderr)
            sys.exit(1)
        print(f"\n[OK] 已通过 API 加固组织 {args.org} 的可控基线项。")
    else:
        print(f"\n[OK] 组织 {args.org} 的 API 可控项均已达标，无需重复 PATCH。")

    if args.team:
        if team_exists:
            tp = subprocess.run(
                ["gh", "api", "-X", "PATCH", f"orgs/{args.org}/teams/{args.team}", "--input", "-"],
                input=json.dumps({"privacy": "secret", "description": args.team_desc}),
                capture_output=True, text=True, encoding="utf-8", errors="replace",
            )
        else:
            tp = subprocess.run(
                ["gh", "api", "-X", "POST", f"orgs/{args.org}/teams", "--input", "-"],
                input=json.dumps({"name": args.team, "privacy": "secret", "description": args.team_desc}),
                capture_output=True, text=True, encoding="utf-8", errors="replace",
            )
        if tp.returncode != 0:
            print(f"[ERROR] 配置 Team {args.team} 失败: {tp.stderr.strip()}", file=sys.stderr)
            sys.exit(1)
        print(f"[OK] Team `{args.team}` 已设为 privacy=secret。")

    print("\n下一步建议执行复检（在 skill 目录 github-org-security-ops/ 下运行，或替换为你的 harness 技能根路径）:")
    print(f"  python scripts/audit_github_orgs.py --org {args.org} --deep")


if __name__ == "__main__":
    main()
