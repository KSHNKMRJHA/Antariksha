"""The page, read as text: mistakes that no error message ever shows."""
import re
import shutil
import subprocess
import unittest

from tests.support import ROOT

WEB = ROOT / "web"
CODE = {p.relative_to(WEB).as_posix(): p.read_text("utf-8") for p in sorted(WEB.rglob("*")) if p.suffix in (".js", ".html") and p.is_file() and "packs" not in p.parts}
ALL = "\n".join(CODE.values())
IDS = set(re.findall(r"""\bid\s*[=:]\s*\\?["'`]([\w-]+)""", ALL)) | set(re.findall(r"""\.id\s*=\s*["'`]([\w-]+)""", ALL))
CATALOG = CODE["ui/glass/catalog.js"]


class Names(unittest.TestCase):
    def missing(self, file):
        out = []
        for n, line in enumerate(CODE[file].split("\n"), 1):
            for m in re.finditer(r"""(?:\$\$?|querySelector(?:All)?|closest|matches)\(\s*(["'`])(.*?)\1""", line):
                out += [f"{file}:{n} #{i}" for i in re.findall(r"#([A-Za-z][\w-]*)", m[2]) if i not in IDS]
            out += [f"{file}:{n} {i}" for i in re.findall(r"""(?:byId|getElementById|clickId)\(\s*["'`]([\w-]+)["'`]\s*\)""", line) if i not in IDS]
        return out

    def test_every_name_that_is_looked_for_exists(self):
        self.assertEqual([m for f in CODE if f.endswith(".js") and f != "ui/glass/shell.js" for m in self.missing(f)], [])

    def test_every_name_in_the_shell_exists(self):
        """here() reads "#crumbs"; the element is called "crumb", so Tara is never told where the person is."""
        self.assertEqual(self.missing("ui/glass/shell.js"), [])


class Catalogue(unittest.TestCase):
    def test_no_option_has_the_id_of_another(self):
        ids = re.findall(r'\{ id: "([\w-]+)", n:', CATALOG)
        self.assertGreater(len(ids), 90)
        self.assertEqual({i for i in ids if ids.count(i) > 1}, set())

    def test_every_option_has_its_control(self):
        used = set(re.findall(r'(?:tickbox|choice|range|\$)\("([\w-]+)"', CATALOG))
        self.assertEqual(used - set(re.findall(r'\bid="([\w-]+)"', CODE["index.html"])), set())

    def test_every_setting_has_a_default(self):
        defaults = re.search(r"const DEFAULTS = Object\.freeze\(\{(.*?)\n\}\);", CODE["studio.js"], re.S)[1]
        self.assertEqual(set(re.findall(r'\.\.\.pref\("(\w+)"\)', CATALOG)) - set(re.findall(r"^\s+(\w+):", defaults, re.M)), set())

    def test_every_command_is_known(self):
        shell = CODE["ui/glass/shell.js"] + CODE["studio.js"]
        for cmd in set(re.findall(r'run: "act:([\w-]+)"', CATALOG)):
            with self.subTest(cmd):
                self.assertRegex(shell, rf'(?:"{cmd}"|\b{re.escape(cmd)})\s*[:,(]|action === "{cmd}"')

    def test_the_promised_number_of_catalogues(self):
        promised = int(re.search(r"All (\d+) catalogues", CATALOG)[1])
        select = re.search(r'<select id="universeDataset".*?</select>', CODE["index.html"], re.S)[0]
        self.assertEqual(select.count("<option"), promised)


class Files(unittest.TestCase):
    def test_every_import_is_on_the_disk(self):
        for file, text in CODE.items():
            for name in re.findall(r"""(?:^|\n)\s*(?:import|export)[^;\n]*?\bfrom\s*["']([./][^"']+)["']""", text):
                path = (WEB / name.lstrip("/")) if name.startswith("/") else (WEB / file).parent / name
                if not name.startswith(("/vendor/", "/data/")):
                    self.assertTrue(path.resolve().is_file(), f"{file} imports {name}")

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_syntax(self):
        bad = []
        for file, text in CODE.items():
            if file.endswith(".js"):
                p = subprocess.run(["node", "--input-type=module", "--check"], input=text, capture_output=True, text=True, encoding="utf-8")
                if p.returncode:
                    bad.append(f"{file}: {p.stderr[:200]}")
        self.assertEqual(bad, [])


if __name__ == "__main__":
    unittest.main()
