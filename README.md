# Codeforces Practice

Your 14 questions from the Codeforces chat, to solve again on your own. The real Codeforces page is in the middle, and the timer, the information, the hints and the submit button are around it. Same look as the Page Reader.

Double-click `run.bat`. It uses the Electron that Alcom already downloaded.

- **Timer:** starts when the question has loaded and stops when Codeforces accepts your code. 30 minutes unless you pick something else, or let it count up. It pauses while you sign in, and it remembers where you were.
- **Hints:** three for each question, one at a time. The last one is nearly the whole idea.
- **Topics** are hidden, because they give a lot away. Press **Show topics** to see them.
- **Check my code:** tells you if it's right or wrong, and why. See below.
- **Submit:** checks your code first. If it looks right, your code is copied and Codeforces opens in your own browser. Paste it there (Ctrl+V) and press Submit. The app waits for the result and shows it, if your username is linked. If it's wrong, nothing is sent unless you press **Submit anyway**.
- **Show the answer:** the idea, the steps, why it works and the complete program. Your list remembers that you saw it.
- **Bars at the bottom:** one per question. Bright means solved. Click one to jump to it.
- **Other questions:** pick them from the lists on the start screen. Or paste any Codeforces link at the top, or type a number like `4A`. They have two hints: the topics, and a button to the official explanation when there is one.

## Your Codeforces account

Type your username (or paste your profile link) on the start screen and press **Link my account**. This reads what is public on Codeforces, so it needs no password. Then you get:

- **Near my level:** questions from your rating up to 200 above it that you haven't solved, 12 for each difficulty.
- **Tried, not solved:** everything you sent code for that was never accepted.
- **All questions:** the whole Codeforces question list. Search by name, number or topic, and pick a difficulty.

It refreshes when you open the app and after every submission here. **Unlink** forgets the account in this app. It doesn't sign you out of the Codeforces page.

| Keys | |
|---|---|
| Ctrl+Enter | Submit |
| Ctrl+Shift+Enter | Check my code |
| Shift+Alt+F | Tidy up: straighten the indentation of all your code |
| Ctrl+H | Hint |
| Ctrl+Space | Pause or go on |
| Ctrl+L | Go to the link box |

## Is my code right?

1. The app compiles your code with the g++ from MSYS2 (the newest one it finds) and runs it on the samples. Python and Java work too, if they are installed.
2. For your 14 questions it also runs hundreds of other inputs, tiny ones and the biggest ones allowed. It knows every right answer, also where many are accepted, and shows you the smallest input it found that breaks your code.
3. Claude reads the question, your code and what happened, and tells you which line is the problem. If Claude says an input breaks your code, the app runs that input before it believes it.

If your code doesn't start at all, Claude still reads all of it: every typing mistake with its line, and whether your idea works.

Python runs with the normal Python here, which is slower than PyPy 3 on Codeforces. So it gets more time, and the app tells you when you need PyPy.

The last check is saved in `logs/last-check.json`, on this computer only.

"Right" means that nothing here could break it. Only Codeforces has the final word.

## The answers

Your 14 have answers that were tested on all those inputs. For any other question Claude writes one when you ask. The app tries it on the samples, lets Claude fix it once if it fails, and tells you how that went. Such a program is only run if it does nothing but read, calculate and print. Answers are kept, so asking again costs nothing.

## Claude in this app

It works like **Ask** in the Page Reader: it runs Claude Code, Anthropic's own program, with your own Claude plan, and counts towards your plan's limits. The app helps you install it and sign in the first time. That happens in your normal browser, so Google sign-in works there. The question and your code are sent to Claude when you check, submit or ask for an answer Claude has to write. Claude has no tools here: it can't open or change files.

While a contest is still running, checking and answers are off. Codeforces forbids AI help until it ends.

## Signing in with Google

Google blocks its sign-in inside every app that has its own browser window ("This browser or app may not be secure"). That is why Submit uses your real browser. If your Codeforces account has its own password, you can **sign in here** on the start screen, and then Submit sends the code without leaving the app.

## Files

- `problems.json`: the questions and their hints. Add your own in the same form.
- `codeforces.js`: links, reading the Codeforces pages, filling the submit form, verdicts. If Codeforces changes its pages, fix it here.
- `tests.js`: the testers for the 14 questions. `run.js`: compiles and runs. `claude.js`: talks to Claude. `answers.json`: the 14 answers.
- `account.js`: your tries, the question list and the picks near your level.
- `main.js`: the window. `ui/`: everything you see. `ui/writing.js`: how Tab, Backspace, Enter and paste behave.
- Your code, times and used hints: `%APPDATA%\codeforces-practice\practice.json`. Answers Claude wrote: `answers.json` next to it.
- Tests: `node --test`.

The code editor is CodeMirror 5 (MIT license, in `ui/cm`).
