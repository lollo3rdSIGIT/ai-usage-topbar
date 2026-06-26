UUID := ai-usage-topbar@lterna
DIST_DIR := dist

.PHONY: all test check pack install uninstall clean validate

all: validate

test:
	node --test

check: test
	node --check extension.js
	node --check prefs.js
	node --check usageParser.js
	node --check test/usageParser.test.js
	node -e "for (const f of ['metadata.json','config.json','package.json']) JSON.parse(require('node:fs').readFileSync(f, 'utf8'))"
	bash -n install.sh
	bash -n uninstall.sh

pack:
	mkdir -p $(DIST_DIR)
	gnome-extensions pack --force --out-dir=$(DIST_DIR) --extra-source=usageParser.js --extra-source=config.json .

validate: check pack

install:
	./install.sh

uninstall:
	./uninstall.sh

clean:
	rm -rf $(DIST_DIR)
