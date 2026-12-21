"""Copy code blocks out of a brief or plan, byte for byte — never retype Persian, never a heredoc.

    python3 scripts/copy-fence.py <markdown> <dest>=<first>-<last> [<dest>=<first>-<last> ...]

<first>-<last> are the 1-indexed content lines between one fence pair (inclusive). The script
refuses unless the line above <first> opens a fence and the line below <last> closes it, so a
miscounted range fails instead of writing half a file. Paths are relative to the repo root.
"""
import pathlib
import sys

root = pathlib.Path(__file__).resolve().parent.parent
if len(sys.argv) < 3:
    sys.exit(__doc__)
lines = (root / sys.argv[1]).read_text(encoding='utf-8').split('\n')

for arg in sys.argv[2:]:
    dest, rng = arg.rsplit('=', 1)
    a, b = (int(x) for x in rng.split('-'))
    if not lines[a - 2].startswith('```'):
        sys.exit(f'{dest}: line {a - 1} is not an opening fence: {lines[a - 2]!r}')
    if lines[b] != '```':
        sys.exit(f'{dest}: line {b + 1} is not a closing fence: {lines[b]!r}')
    (root / dest).write_text('\n'.join(lines[a - 1:b]) + '\n', encoding='utf-8')
    print(f'{dest}: {b - a + 1} lines')
