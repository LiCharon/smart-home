"""Keep SQL and SQLite dependencies inside the existing data layer."""
import ast
from pathlib import Path

APP = Path(__file__).parents[1] / 'app'


def test_sql_boundary():
    leaks = []
    for path in APP.rglob('*.py'):
        relative = path.relative_to(APP)
        if relative.parts[0] == 'data':
            continue
        for node in ast.walk(ast.parse(path.read_text(encoding='utf8'))):
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                if node.func.attr in ('execute', 'executemany', 'executescript'):
                    leaks.append(f'{relative}:{node.lineno}')
            if isinstance(node, ast.Import) and any(module.name == 'sqlite3' for module in node.names):
                leaks.append(str(relative))
            if isinstance(node, ast.ImportFrom) and node.module == 'sqlite3':
                leaks.append(str(relative))
    assert not leaks, leaks
