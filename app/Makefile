APP := .build/Photography.app
CONTENTS := $(APP)/Contents
BINARY := $(CONTENTS)/MacOS/Photography

.PHONY: build run install
build: $(BINARY) .build/Photography.icns
	mkdir -p $(CONTENTS)/Resources
	cp .build/Photography.icns $(CONTENTS)/Resources/
	cp Info.plist $(CONTENTS)/
	cd .. && pwd > app/$(CONTENTS)/Resources/project
	codesign --force --sign - $(APP)
	codesign --verify --strict $(APP)

$(BINARY): $(wildcard Sources/*.swift) Makefile
	mkdir -p $(CONTENTS)/MacOS
	swiftc -swift-version 6 -parse-as-library -module-cache-path .build/modules -target $(shell uname -m)-apple-macosx15.0 Sources/*.swift -o $@

.build/Photography.icns: Photography.png Makefile
	mkdir -p .build/Photography.iconset
	set -e; for size in 16 32 128 256 512; do \
		base=.build/Photography.iconset/icon_$${size}x$${size}; \
		sips -Z $$size $< --out $$base.png >/dev/null; \
		sips -Z $$((size * 2)) $< --out $$base@2x.png >/dev/null; \
	done
	iconutil -c icns .build/Photography.iconset -o $@

run: build
	open $(APP)

install: build
	mkdir -p ~/Applications
	ditto $(APP) ~/Applications/Photography.app
	touch ~/Applications/Photography.app
