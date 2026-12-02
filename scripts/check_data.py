"""Opens a GitHub issue (which GitHub emails to the repo owner) for each piece of data the dashboard is missing,
and closes those issues again once the data is in. Run by each repo's GitHub Actions workflow after the build:

    python scripts/check_data.py ROOT

What counts as missing comes from week_ahead.py: no next start on file, a next start (or the one after) at a course
scripts/course_library.json does not have, a venue still TBA, or a hand-kept start that has ended without a result.
One issue per problem, titled "Needs data: ...", so a problem is reported once, not every Monday.

Optional direct email: if the repo has secrets GMAIL_USER and GMAIL_APP_PASSWORD (a Gmail app password), new
problems are also emailed to NOTIFY_TO (default: GMAIL_USER). No Claude or other paid service is involved.
Without GITHUB_TOKEN (e.g. run by hand) it only prints the problems.
"""
import json
import os
import smtplib
import sys
import urllib.request
from email.message import EmailMessage

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import week_ahead

PREFIX = "Needs data: "
OWNER_MENTION = os.environ.get("NOTIFY_GITHUB_USER", "Sawyersmith18")


def api(method, path, body=None):
    req = urllib.request.Request("https://api.github.com/repos/" + os.environ["GITHUB_REPOSITORY"] + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Authorization": "Bearer " + os.environ["GITHUB_TOKEN"], "Accept": "application/vnd.github+json",
                                          "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read() or b"null")


def title_of(problem):
    first = problem.split(". ")[0].rstrip(".")
    return PREFIX + (first if len(first) <= 110 else first[:107] + "...")


def email(new, repo):
    user, pw = os.environ.get("GMAIL_USER"), os.environ.get("GMAIL_APP_PASSWORD")
    if not (user and pw):
        return
    m = EmailMessage()
    m["Subject"] = f"{repo.split('/')[-1]}: we need to gather more data"
    m["From"], m["To"] = user, os.environ.get("NOTIFY_TO") or user
    m.set_content("The dashboard's weekly check found data it doesn't have yet:\n\n" + "\n\n".join("- " + p for p in new)
                  + f"\n\nIssues: https://github.com/{repo}/issues\n")
    with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=30) as s:
        s.login(user, pw)
        s.send_message(m)
    print("emailed", m["To"])


def main():
    root = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else ".")
    problems = week_ahead.build(root)[1]
    for p in problems:
        print("needs data:", p)
    if not problems:
        print("week-ahead data: nothing missing")
    if not (os.environ.get("GITHUB_TOKEN") and os.environ.get("GITHUB_REPOSITORY")):
        return
    repo = os.environ["GITHUB_REPOSITORY"]
    want = {title_of(p): p for p in problems}
    open_issues = [i for i in api("GET", "/issues?state=open&per_page=100") if i["title"].startswith(PREFIX) and "pull_request" not in i]
    have = {i["title"]: i for i in open_issues}
    new = []
    for t, p in want.items():
        if t in have:
            continue
        body = (f"{p}\n\nThe dashboard's weekly check (GitHub Actions, no Claude credits) found this. "
                f"Once the data is added and the next build runs, this issue closes itself.\n\n@{OWNER_MENTION}")
        api("POST", "/issues", {"title": t, "body": body})
        print("opened:", t)
        new.append(p)
    for t, i in have.items():
        if t not in want:
            api("POST", f"/issues/{i['number']}/comments", {"body": "The latest build has this data now. Closing."})
            api("PATCH", f"/issues/{i['number']}", {"state": "closed", "state_reason": "completed"})
            print("closed:", t)
    if new:
        try:
            email(new, repo)
        except Exception as e:      # the issue is the record; a mail failure shouldn't fail the build
            print("email not sent:", e)


if __name__ == "__main__":
    main()
