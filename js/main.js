/**
 * SPDX-FileCopyrightText: 2026 Alex
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

/*
 * Mail has no hook for clicks on attachments. This script handles them before
 * Mail does and reads the address of the file from the Vue component of the
 * attachment. If Mail changes its components, nothing matches and the click does
 * what it does in Mail.
 *
 * The file is fetched and shown with a type from a fixed list. Its own type is
 * not trusted, as an HTML page or SVG image would belong to the same origin as
 * Nextcloud.
 */
(function() {
	'use strict'

	const COMPOSER_ATTACHMENT = 'li.composer-attachment'
	const MESSAGE_ATTACHMENT = '.mail-message-attachments .attachment'

	const TYPE_BY_EXTENSION = {
		pdf: 'application/pdf',
		png: 'image/png',
		jpg: 'image/jpeg',
		jpeg: 'image/jpeg',
		gif: 'image/gif',
		webp: 'image/webp',
		bmp: 'image/bmp',
		txt: 'text/plain',
		log: 'text/plain',
		csv: 'text/plain',
	}
	const VIEWABLE_TYPES = new Set(Object.values(TYPE_BY_EXTENSION))
	const GENERIC_TYPE = /^application\/(octet-stream|x-download|force-download|binary|unknown)$/

	function typeByName(name) {
		const extension = /\.([a-z0-9]+)\s*$/i.exec(String(name ?? ''))?.[1].toLowerCase()
		return Object.hasOwn(TYPE_BY_EXTENSION, extension) ? TYPE_BY_EXTENSION[extension] : null
	}

	/**
	 * @param {string} name Name of the file
	 * @param {string} type Type of the file as told by the sender or server
	 * @return {string|null} The type to show it with or null to download it
	 */
	function viewableType(name, type) {
		const clean = String(type ?? '').split(';')[0].trim().toLowerCase()
		if (clean === '' || GENERIC_TYPE.test(clean)) {
			return typeByName(name)
		}
		if (VIEWABLE_TYPES.has(clean)) {
			return clean
		}
		return clean.startsWith('text/') ? 'text/plain' : null
	}

	/**
	 * Find the Vue 3 component that renders an element. Production builds do not
	 * link elements to components, so search from the root of the app.
	 */
	function findVue3(element) {
		let root = element
		while (root && !root.__vue_app__) {
			root = root.parentElement
		}
		// Dialogs are not inside the element of the app
		root ??= [...document.querySelectorAll('body *')].find((node) => node.__vue_app__)
		const queue = [root?._vnode]
		while (queue.length > 0) {
			const node = queue.pop()
			if (!node || typeof node !== 'object') {
				continue
			}
			if (node.component) {
				if (node.el === element && !node.component.subTree?.component) {
					return node.component
				}
				queue.push(node.component.subTree)
			}
			if (node.suspense) {
				queue.push(node.suspense.activeBranch)
			}
			if (Array.isArray(node.children)) {
				queue.push(...node.children)
			}
		}
		return null
	}

	/**
	 * @param {Element} element Root element of a component
	 * @return {{props: object, parentProps: object}|null}
	 */
	function componentOf(element) {
		if (element.__vue__) {
			return { props: element.__vue__.$props ?? {}, parentProps: element.__vue__.$parent?.$props ?? {} }
		}
		const component = findVue3(element)
		return component && { props: component.props ?? {}, parentProps: component.parent?.props ?? {} }
	}

	/*
	 * After an upload Mail only knows the name and size of the file, and there is
	 * no address to read it from. So remember the files that are added to the page.
	 */
	const addedFiles = []

	function rememberFiles(event) {
		const files = event.type === 'change' ? event.target?.files : (event.dataTransfer ?? event.clipboardData)?.files
		addedFiles.push(...(files ?? []))
	}

	for (const type of ['change', 'drop', 'paste']) {
		document.addEventListener(type, rememberFiles, true)
	}

	/**
	 * Attachment of an email that is being written
	 */
	function resolveComposerAttachment(element) {
		const component = componentOf(element)
		const attachment = component?.props.attachment
		if (!attachment) {
			return null
		}
		if (attachment.type === 'local') {
			const file = addedFiles.findLast((other) => other.name === attachment.fileName && other.size === attachment.total)
			if (file) {
				return { file, name: file.name, type: file.type }
			}
		}
		// Only the list of the parent has the address of the file
		const list = component.parentProps.modelValue ?? component.parentProps.value ?? []
		const sameId = list.filter((other) => String(other.id) === String(attachment.id))
		const saved = sameId.find((other) => other.type === attachment.type) ?? sameId[0]
		const name = attachment.displayName || attachment.fileName || saved?.fileName || 'attachment'
		if (saved?.downloadUrl) {
			return { url: saved.downloadUrl, name, type: saved.mime }
		}
		if (attachment.type === 'cloud' && attachment.fileName) {
			const path = String(attachment.fileName).replace(/^\/+/, '')
			const url = [OC.linkToRemote('dav'), 'files', encodeURIComponent(OC.getCurrentUser().uid)]
				.concat(path.split('/').map(encodeURIComponent)).join('/')
			return { url, name }
		}
		return { url: null, name }
	}

	/**
	 * Attachment of a received email, null if Mail should handle it
	 */
	function resolveMessageAttachment(element) {
		const props = componentOf(element)?.props
		if (!props?.url || props.isCalendarEvent) {
			return null
		}
		const guessed = typeByName(props.fileName)
		const isPdf = guessed === 'application/pdf' || /^application\/pdf/i.test(props.mime ?? '')
		if (!isPdf && (props.canPreview || props.isImage || !guessed)) {
			return null
		}
		return { url: props.url, name: props.fileName || 'attachment', type: props.mime }
	}

	/**
	 * Make sure that a file of the device can still be read
	 */
	async function readable(file) {
		try {
			await file.slice(0, 1).arrayBuffer()
		} catch {
			throw new Error('It was changed, moved or deleted on your device after you added it.')
		}
		return file
	}

	async function download(url) {
		const response = await fetch(url, {
			credentials: 'same-origin',
			headers: { requesttoken: OC.requestToken },
		})
		if (!response.ok) {
			throw new Error('HTTP ' + response.status)
		}
		const content = await response.blob()
		return new Blob([content], { type: response.headers.get('Content-Type') ?? '' })
	}

	async function open({ url, file, name, type }) {
		if (!url && !file) {
			window.alert('This file cannot be opened yet. Save the draft, close it and open it again to view the file.')
			return
		}
		// Open the tab during the click, otherwise the browser blocks it
		const tab = window.open('', '_blank')
		try {
			const content = file ? await readable(file) : await download(url)
			const viewType = viewableType(name, type || content.type)
			const blob = new Blob([content], { type: viewType ?? 'application/octet-stream' })
			const blobUrl = URL.createObjectURL(blob)
			if (tab && viewType) {
				tab.location.href = blobUrl
			} else {
				tab?.close()
				const link = document.createElement('a')
				link.href = blobUrl
				link.download = name
				link.click()
			}
			setTimeout(() => URL.revokeObjectURL(blobUrl), 5 * 60 * 1000)
		} catch (error) {
			tab?.close()
			console.error('mail_open_attachments: could not open the attachment', error)
			window.alert('Could not open the attachment: ' + error.message)
		}
	}

	document.addEventListener('click', (event) => {
		// Leave the buttons and the menu of an attachment to Mail
		if (event.button !== 0 || !event.target.closest || event.target.closest('button, .action-item, [role="menu"]')) {
			return
		}
		const composerAttachment = event.target.closest(COMPOSER_ATTACHMENT)
		const messageAttachment = event.target.closest(MESSAGE_ATTACHMENT)
		const target = composerAttachment
			? resolveComposerAttachment(composerAttachment)
			: messageAttachment && resolveMessageAttachment(messageAttachment)
		if (target) {
			event.preventDefault()
			event.stopPropagation()
			open(target)
		}
	}, true)

	const style = document.createElement('style')
	style.textContent = `
		[data-mail-open-attachments="open"] :is(.attachment-preview, .attachment-inner, .mail-attachment-img--wrapper, .mail-attached--content) { cursor: pointer; }
		[data-mail-open-attachments="open"]:hover :is(.new-message-attachment-name, .attachment-name) { text-decoration: underline; }
	`
	document.head.append(style)

	/**
	 * Show which attachments can be opened
	 */
	function mark(selector, resolve) {
		document.querySelectorAll(`:is(${selector}):not([data-mail-open-attachments])`).forEach((element) => {
			const target = resolve(element)
			element.dataset.mailOpenAttachments = target ? 'open' : ''
			if (target) {
				element.title = 'Click to open in a new tab'
			}
		})
	}

	new MutationObserver(() => {
		mark(COMPOSER_ATTACHMENT, resolveComposerAttachment)
		mark(MESSAGE_ATTACHMENT, resolveMessageAttachment)
	}).observe(document.documentElement, { childList: true, subtree: true })
})()
