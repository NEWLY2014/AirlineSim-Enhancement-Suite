class AESMenu {
    #container
    #legacy
    #button
    #menu
    #fallback?: HTMLButtonElement
    #visibility?: IntersectionObserver
    #onOutsideClick
    #onKeydown

    constructor(target: Element) {

        this.#legacy = target.tagName === "LI"
        this.#container = this.#createContainer(this.#legacy)
        this.#button = this.#createButton(target)
        this.#menu = this.#createMenu()
        this.#container.append(this.#button, this.#menu)

        if (this.#legacy) target.after(this.#container);
        else target.append(this.#container);
        if (this.#legacy) {
            this.#container.addEventListener('mouseenter', () => {
                if (this.#supportsHover()) this.#setOpen(true);
            });
            this.#container.addEventListener('mouseleave', () => {
                if (this.#supportsHover()) this.#setOpen(false);
            });
        }
        if (!this.#legacy && typeof IntersectionObserver !== 'undefined') {
            // Observe the button itself: the wrapper has no box on mobile.
            this.#visibility = new IntersectionObserver(([entry]) => {
                if (!this.#container.isConnected) return;
                const bar = target.getBoundingClientRect();
                const headerOnScreen = bar.bottom > 0 && bar.top < window.innerHeight;
                if (headerOnScreen && entry.intersectionRatio < 0.5) this.#showFallback();
                else this.#removeFallback();
            }, {threshold:[0, 0.5, 1]});
            this.#visibility.observe(this.#button);
        }
        this.#button.addEventListener('click', event => {
            event.preventDefault();
            if (this.#legacy) event.stopPropagation();
            this.#setOpen(Boolean(this.#menu.hidden));
        });
        this.#onOutsideClick = (event: MouseEvent) => {
            if (event.target instanceof Node && !this.#container.contains(event.target) && !this.#fallback?.contains(event.target)) this.#setOpen(false);
        };
        this.#onKeydown = (event: KeyboardEvent) => {
            if (!this.#legacy && (target.contains(event.target as Node) || event.target === this.#fallback) && !event.altKey && !event.ctrlKey && !event.metaKey) {
                const peers = Array.from(target.querySelectorAll<HTMLElement>(':scope > [role="menuitem"]:not([aria-disabled="true"]):not(:disabled)'));
                const onToggle = event.target === this.#button || event.target === this.#fallback;
                if (onToggle && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.#setOpen(true);
                    this.#menu.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
                    return;
                }
                const nativeNeighbor = event.key === 'ArrowLeft' ? peers.at(-1) : peers[0];
                if (onToggle && nativeNeighbor && ['ArrowRight', 'ArrowLeft'].includes(event.key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    this.#setOpen(false);
                    nativeNeighbor.focus();
                    return;
                }
                const entersAES = (event.key === 'ArrowRight' && event.target === peers.at(-1)) ||
                    (event.key === 'ArrowLeft' && event.target === peers[0]);
                if (entersAES && !target.querySelector(':scope > [aria-expanded="true"]')) {
                    event.preventDefault();
                    event.stopPropagation();
                    (this.#fallback || this.#button).focus();
                    return;
                }
                if ((onToggle || this.#menu.contains(event.target as Node)) && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
                    event.preventDefault();
                    event.stopPropagation();
                    const items = Array.from(this.#menu.querySelectorAll<HTMLElement>('[role="menuitem"]'));
                    const index = items.indexOf(document.activeElement as HTMLElement);
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
                        event.key === 'ArrowDown' ? (index + 1) % items.length :
                        (index < 0 ? items.length - 1 : (index + items.length - 1) % items.length);
                    this.#setOpen(true);
                    items[next]?.focus();
                    return;
                }
            }
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !this.#menu.hidden) {
                this.#setOpen(false);
            }
            if (event.key === 'Escape' && !this.#menu.hidden) {
                const fromMenu = event.target instanceof Node &&
                    (this.#container.contains(event.target) || event.target === this.#fallback);
                this.#setOpen(false);
                if (fromMenu) {
                    event.preventDefault();
                    event.stopPropagation();
                    (this.#fallback || this.#button).focus();
                }
            }
        };
        this.#menu.addEventListener('click', () => this.#setOpen(false));
        document.addEventListener('pointerdown', this.#onOutsideClick);
        document.addEventListener('click', this.#onOutsideClick);
        document.addEventListener('keydown', this.#onKeydown, true);
        AES.setElementLanguage(this.#container)
    }

    /**
     * Creates the menu container
     * @returns {HTMLElement} container
     */
    #createContainer(legacy: boolean) {
        const container = document.createElement(legacy ? "li" : "div")
        container.id = "aes-menu"
        container.className = legacy ? "dropdown aes-navigation-legacy" : "aes-navigation"
        return container
    }

    /**
     * Creates the menu toggle button
     * @returns {HTMLElement} button
     */
    #createButton(target: Element) {
        const button: HTMLElement = document.createElement(this.#legacy ? "a" : "button")
        if (this.#legacy) {
            button.setAttribute("href", "#")
            button.setAttribute("role", "button")
            button.addEventListener("keydown", event => {
                if (event.key === " ") {
                    event.preventDefault()
                    button.click()
                }
            })
        } else {
            button.setAttribute("type", "button")
        }
        button.setAttribute("tabindex", "0")
        button.setAttribute("aria-expanded", "false")
        button.setAttribute("aria-controls", "aes-menu-items")
        button.className = "dropdown-toggle"
        button.innerHTML = this.#legacy ? 'AES <span class="caret"></span>' : `
            <svg class="aes-menu-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <rect x="3" y="3" width="7" height="7" rx="1"/>
                <rect x="14" y="3" width="7" height="7" rx="1"/>
                <rect x="3" y="14" width="7" height="7" rx="1"/>
                <rect x="14" y="14" width="7" height="7" rx="1"/>
            </svg>
            <span>AES</span>
            <svg class="aes-menu-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6l6 -6"/></svg>
        `

        if (!this.#legacy) {
            this.applyNativeTrigger(target, button)
            button.setAttribute('aria-label', 'AES')
            button.setAttribute('role', 'menuitem')
            button.setAttribute('aria-haspopup', 'menu')
        }

        return button
    }

    // A React shell can mount the menubar before its buttons.
    applyNativeTrigger(target: Element, button: HTMLElement = this.#button) {
        if (this.#legacy || button.classList.contains('aes-native-trigger')) return
        const peer = target.querySelector(':scope > button[role="menuitem"]')
        const icon = peer?.querySelector(':scope > svg')
        const label = peer?.querySelector(':scope > span')
        const chevron = label?.nextElementSibling
        if (peer?.className && icon && label && chevron) {
            button.classList.add('aes-native-trigger', ...peer.classList)
            const aesIcon = button.querySelector('svg')!
            aesIcon.setAttribute('class', icon.getAttribute('class') || '')
            button.querySelector('span')!.className = label.className
            button.lastElementChild!.replaceWith(chevron.cloneNode(true))
        }
    }

    /**
     * Creates the menu
     * @returns {HTMLElement} menu
     */
    #createMenu() {
        const menu = document.createElement("ul")
        menu.className = this.#legacy ? "aes-menu-items dropdown-menu" : "aes-menu-items"
        if (!this.#legacy) {
            menu.setAttribute("role", "menu")
            menu.setAttribute("aria-label", "AES")
        }
        menu.id = "aes-menu-items"
        menu.hidden = true
        const menuItems = []
        const content = [{
            label: AESI18n.t("Community"),
            isHeader: true
        },{
            label: AESI18n.t("Forum Topic"),
            href: "https://forums.airlinesim.aero/t/introducing-airlinesim-enhancement-suite-beta/",
            newWindow: true
        },{
            label: "Discord",
            href: "https://discord.com/channels/113555701774749696/1249639537450160138",
            newWindow: true
        },{
            isDivider: true
        },{
            label: AESI18n.t("Support"),
            isHeader: true
        },{
            label: AESI18n.t("Report a Bug"),
            href: `https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite/issues/new?body=AES:%20v${chrome.runtime.getManifest().version_name}%0AChrome:%20v${window.navigator.userAgent.match(/Chrom(?:e|ium)\/([0-9]+)/)?.[1] || 'unknown'}%0A%0A`,
            newWindow: true,
            icon: { className: "fa-bug" }
        },{
            label: AESI18n.t("Handbook"),
            href: "https://docs.google.com/document/d/1hzMHb3hTBXSZNtuDKoBuvx1HP9CgB7wVYR59yDYympg/",
            newWindow: true,
            icon: { className: "fa-book" }
        },{
            label: "GitHub",
            href: "https://github.com/NEWLY2014/AirlineSim-Enhancement-Suite",
            newWindow: true,
            icon: { className: "fa-github" }
        },{
            isDivider: true
        },{
            label: AESI18n.t("About AES"),
            icon: { className: "fa-info" },
            action: () => document.dispatchEvent(new CustomEvent('aes:show-about'))
        }]
        for (const item of content) {
            let menuItem = this.#createMenuItem(item)
            menuItems.push(menuItem)
        }
        for (const item of menuItems) {
            menu.append(item)
        }

        return menu
    }

    /**
     * Creates a menu item
     * @param {object} content - object containing information required to build the item
     * @returns {HTMLElement} menuItem
     */
    #createMenuItem(content: AESModel.MenuItem) {
        const menuItem = document.createElement("li")
        let menuItemContent: string | HTMLElement = ""
        let icon: HTMLSpanElement | undefined
        if (content.label) {
            menuItemContent = content.label
        }
        if (content.isDivider) {
            menuItem.className = "divider"
            return menuItem
        }
        if (content.isHeader) {
            menuItem.className = "dropdown-header"
        }
        if (this.#legacy && (content.icon || content.newWindow)) {
            icon = document.createElement("span")
            icon.setAttribute("aria-hidden", "true")
        }
        if (content.icon && icon) {
            icon.className = `fa ${content.icon.className}`
        }
        if (content.action) {
            const action = content.action;
            const button: HTMLElement = document.createElement(this.#legacy ? "a" : "button")
            if (this.#legacy) {
                button.setAttribute("href", "#")
                button.setAttribute("role", "button")
            } else {
                button.setAttribute("type", "button")
            }
            button.setAttribute("tabindex", "0")
            button.style.cursor = "pointer"
            if (icon) {
                button.append(icon)
            }
            button.append(content.label || "")
            button.addEventListener('click', event => {
                event.preventDefault();
                action();
            });
            menuItemContent = button
        }
        if (content.href) {
            const link = document.createElement("a")
            link.setAttribute("href", content.href)
            if (content.newWindow && !content.icon && icon) {
                icon.className = "fa fa-external-link"
            }
            if (content.newWindow) {
                link.setAttribute("target", "_blank")
                link.setAttribute("rel", "noreferrer noopener")
            }
            if (icon) {
                link.append(icon)
            }
            link.append(content.label || "")
            menuItemContent = link
        }
        if (!this.#legacy) {
            menuItem.setAttribute("role", "none")
            if (menuItemContent instanceof HTMLElement) menuItemContent.setAttribute("role", "menuitem")
        }
        menuItem.append(menuItemContent)
        return menuItem
    }

    #supportsHover() {
        // Follow the game's actual collapsed navigation, including zoom and
        // theme-specific breakpoints, rather than assuming a viewport width.
        const toggle = this.#container.closest('nav')?.querySelector('.navbar-toggle');
        if (toggle && getComputedStyle(toggle).display !== 'none') return false;
        return !window.matchMedia || window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    }

    #showFallback() {
        if (this.#fallback?.isConnected) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.id = 'aes-overflow-toggle';
        button.textContent = 'AES';
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-controls', this.#menu.id);
        button.setAttribute('aria-expanded', 'false');
        button.addEventListener('click', () => this.#setOpen(Boolean(this.#menu.hidden)));
        this.#setOpen(false);
        this.#fallback = button;
        document.body.append(button);
    }

    #removeFallback() {
        if (!this.#fallback) return;
        const restoreFocus = document.activeElement === this.#fallback || this.#menu.contains(document.activeElement);
        this.#setOpen(false);
        this.#fallback.remove();
        this.#fallback = undefined;
        if (restoreFocus) this.#button.focus();
    }

    owns(container: Element) {
        return container === this.#container && this.#button.parentElement === container && this.#menu.parentElement === container;
    }

    #setOpen(open: boolean) {
        if (this.#menu.hasAttribute('popover') && this.#menu.matches(':popover-open')) this.#menu.hidePopover();
        this.#menu.hidden = !open;
        this.#container.classList.toggle("open", open);
        this.#button.setAttribute('aria-expanded', String(open));
        this.#button.toggleAttribute('data-popup-open', open);
        this.#fallback?.setAttribute('aria-expanded', String(open));
        this.#menu.removeAttribute('popover');
        if (open && this.#fallback) {
            this.#menu.setAttribute('popover', 'manual');
            this.#menu.showPopover();
            return;
        }
        this.#menu.style.removeProperty('--aes-menu-shift');
        if (open && !this.#legacy && getComputedStyle(this.#menu).position === 'absolute') {
            const bounds = this.#menu.getBoundingClientRect();
            this.#menu.style.setProperty('--aes-menu-shift', Math.min(0, window.innerWidth - bounds.right) + 'px');
        }
    }

    destroy() {
        this.#visibility?.disconnect();
        this.#fallback?.remove();
        document.removeEventListener('pointerdown', this.#onOutsideClick);
        document.removeEventListener('click', this.#onOutsideClick);
        document.removeEventListener('keydown', this.#onKeydown, true);
        if (this.#container) {
            this.#container.remove()
        }
    }
}

AES.runContentScript("module:aes-menu", function() {
    let aesMenu: AESMenu | null = null
    const observer = new MutationObserver(function() {
        updateMenu()
    })

    function getMainTarget() {
        return document.querySelector("#as-navbar-main-collapse .navbar-nav > li:nth-child(5)") ||
            document.querySelector("#as-navbar-main-collapse .navbar-nav > li:last-child") ||
            document.querySelector(".as-navbar-main .navbar-nav > li:nth-child(5)") ||
            document.querySelector(".as-navbar-main .navbar-nav > li:last-child") ||
            AES.getGameMenubar()
    }

    function ensureAESMenu() {
        if (!AES.isContextActive()) return false
        let existing = document.getElementById("aes-menu")
        if (!existing || !aesMenu?.owns(existing)) {
            // The header can disappear before its replacement arrives. Retire listeners
            // and the body-level fallback even when there is no new insertion point.
            aesMenu?.destroy()
            existing?.remove()
            document.getElementById('aes-overflow-toggle')?.remove()
            aesMenu = null
            existing = null
        }
        if (existing && !existing.closest("#as-navbar-meta-collapse") &&
            (existing.tagName === 'LI' || existing.parentElement === AES.getGameMenubar())) {
            if (existing.parentElement) aesMenu?.applyNativeTrigger(existing.parentElement)
            return true
        }

        // The legacy portal can render only its top navigation. Prefer the
        // game menu again if the main navigation is hydrated later.
        const main = getMainTarget()
        if (!main && existing?.isConnected) return true
        const target = main || document.querySelector("#as-navbar-meta-collapse .navbar-nav > li:last-child")
        if (!target || !AES.isContextActive()) {
            return false
        }

        if (aesMenu && typeof aesMenu.destroy === "function") {
            aesMenu.destroy()
        }
        aesMenu = new AESMenu(target)
        return true
    }

    function updateMenu() {
        const mounted = ensureAESMenu()
        if (typeof AESStartup !== 'undefined') AESStartup.menuState(mounted)
    }
    if (typeof AESStartup !== 'undefined') AESStartup.registerMenuProbe(menu => aesMenu?.owns(menu) ?? false)
    updateMenu()
    // The game can identify an existing header as the menubar without inserting another node.
    observer.observe(document, {
        childList: true, subtree: true,
        attributeFilter: ['id', 'class', 'role', 'aria-haspopup']
    })
    window.addEventListener('pagehide', event => { if (!event.persisted) observer.disconnect() })
}, { ready: false });
