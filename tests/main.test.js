/**
 * SPDX-FileCopyrightText: 2026 Alex
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { test } = require('node:test')
const vm = require('node:vm')

const script = readFileSync(join(__dirname, '../js/main.js'), 'utf8')

/** Click an attachment in a fake page and return what happened */
async function click(element, { serverType = 'application/octet-stream', status = 200, onButton = false, events = [] } = {}) {
	const result = { handled: false, fetched: null, shown: null, downloaded: null, alert: null }
	const listeners = {}
	const blobs = []
	vm.runInNewContext(script, {
		window: {
			open: () => ({
				location: { set href(url) { result.shown = blobs[url].type } },
				close() {},
			}),
			alert: (text) => { result.alert = text },
		},
		document: {
			addEventListener: (name, handler) => { listeners[name] = handler },
			createElement: () => ({ click() { result.downloaded = this.download } }),
			querySelectorAll: () => element.app ? [element.app] : [],
			head: { append() {} },
		},
		MutationObserver: class { observe() {} },
		OC: { requestToken: 'token', linkToRemote: (name) => '/remote.php/' + name, getCurrentUser: () => ({ uid: 'a b' }) },
		fetch: async (url) => {
			result.fetched = url
			return { ok: status === 200, status, headers: { get: () => serverType }, blob: async () => 'content' }
		},
		Blob: class { constructor(parts, { type }) { this.type = type; result.content = parts[0] } },
		URL: { createObjectURL: (blob) => blobs.push(blob) - 1, revokeObjectURL() {} },
		console: { error() {} },
		setTimeout() {},
	})
	events.forEach((event) => listeners[event.type](event))
	listeners.click({
		button: 0,
		target: { closest: (selector) => selector.startsWith('button') ? onButton : selector === element.selector ? element : null },
		preventDefault() { result.handled = true },
		stopPropagation() {},
	})
	await new Promise(setImmediate)
	return result
}

const COMPOSER = 'li.composer-attachment'
const MESSAGE = '.mail-message-attachments .attachment'

const vue2 = (selector, props, parentProps) => ({ selector, __vue__: { $props: props, $parent: { $props: parentProps } } })

function vue3(selector, props, parentProps) {
	const element = { selector }
	const parent = { props: parentProps }
	const child = { el: element, component: { props, parent, subTree: { el: element, children: 'text' } } }
	parent.subTree = { children: [null, { el: {}, component: { props: {}, subTree: {} } }, child] }
	element.app = { __vue_app__: {}, _vnode: { component: { subTree: { children: [{ suspense: { activeBranch: { component: parent } } }] } } } }
	return element
}

const saved = { id: 2, type: 'message-attachment', fileName: 'a.pdf', mime: 'application/pdf', downloadUrl: '/a' }
const chip = { attachment: { id: 2, type: 'message-attachment', fileName: 'a.pdf' } }

test('opens an attachment of a draft in Mail 5 and 6', async () => {
	for (const element of [vue2(COMPOSER, chip, { value: [saved] }), vue3(COMPOSER, chip, { modelValue: [saved] })]) {
		const result = await click(element)
		assert.equal(result.fetched, '/a')
		assert.equal(result.shown, 'application/pdf')
	}
})

test('opens an attachment from Files', async () => {
	const cloud = { attachment: { id: 9, type: 'cloud', fileName: '/x y/ä.png' } }
	const result = await click(vue3(COMPOSER, cloud, { modelValue: [] }), { serverType: 'image/png' })
	assert.equal(result.fetched, '/remote.php/dav/files/a%20b/x%20y/%C3%A4.png')
	assert.equal(result.shown, 'image/png')
})

const file = (name, size, type, readable = true) => ({ name, size, type, slice: () => ({ arrayBuffer: async () => { if (!readable) throw new Error('gone') } }) })
const upload = (fileName, total) => ({ attachment: { type: 'local', fileName, total } })

test('opens a file that was just added in Mail 5 and 6', async () => {
	const pdf = file('a.pdf', 5, 'application/pdf')
	const events = [
		{ type: 'change', target: { files: [pdf] } },
		{ type: 'drop', dataTransfer: { files: [pdf] } },
		{ type: 'paste', clipboardData: { files: [pdf] } },
	]
	for (const event of events) {
		for (const element of [vue2(COMPOSER, upload('a.pdf', 5), { value: [] }), vue3(COMPOSER, upload('a.pdf', 5), { modelValue: [] })]) {
			const result = await click(element, { events: [event] })
			assert.equal(result.fetched, null)
			assert.equal(result.shown, 'application/pdf')
			assert.equal(result.content, pdf)
		}
	}
})

test('picks the added file by name and size, the latest one first', async () => {
	const files = [file('a.txt', 5, 'text/plain'), file('a.txt', 5, 'text/plain'), file('a.txt', 6, 'text/plain'), file('b.txt', 5, 'text/plain')]
	const result = await click(vue3(COMPOSER, upload('a.txt', 5), { modelValue: [] }), { events: [{ type: 'change', target: { files } }] })
	assert.equal(result.content, files[1])
})

test('never shows an added HTML or SVG file as such', async () => {
	const open = (name, type) => click(vue3(COMPOSER, upload(name, 1), { modelValue: [] }), { events: [{ type: 'change', target: { files: [file(name, 1, type)] } }] })
	assert.equal((await open('a.html', 'text/html')).shown, 'text/plain')
	const svg = await open('a.svg', 'image/svg+xml')
	assert.equal(svg.shown, null)
	assert.equal(svg.downloaded, 'a.svg')
})

test('reports an added file that is gone', async () => {
	const files = [file('a.pdf', 5, 'application/pdf', false)]
	const result = await click(vue3(COMPOSER, upload('a.pdf', 5), { modelValue: [] }), { events: [{ type: 'change', target: { files } }] })
	assert.equal(result.shown, null)
	assert.match(result.alert, /changed, moved or deleted/)
})

test('ignores changes and pastes without files', async () => {
	const events = [{ type: 'change', target: {} }, { type: 'change', target: { files: null } }, { type: 'paste', clipboardData: null }, { type: 'drop', dataTransfer: { files: [] } }]
	assert.equal((await click(vue3(COMPOSER, chip, { modelValue: [saved] }), { events })).fetched, '/a')
})

test('explains why a new upload cannot be opened', async () => {
	const result = await click(vue3(COMPOSER, { attachment: { id: 1, type: 'local', fileName: 'a.pdf' } }, { modelValue: [] }))
	assert.equal(result.fetched, null)
	assert.match(result.alert, /cannot be opened yet/)
})

test('opens a PDF of an email in Mail 5 and 6', async () => {
	const props = { url: '/b', fileName: 'b.PDF', mime: 'application/octet-stream', canPreview: true }
	for (const element of [vue2(MESSAGE, props), vue3(MESSAGE, props)]) {
		assert.equal((await click(element)).shown, 'application/pdf')
	}
})

test('never shows HTML or SVG as such', async () => {
	const open = (fileName, mime) => click(vue3(MESSAGE, { url: '/b', fileName, mime }))
	assert.equal((await open('b.txt', 'text/html; charset=utf-8')).shown, 'text/plain')
	assert.equal((await open('b.pdf', 'text/html')).shown, 'text/plain')
	const svg = await open('b.txt', 'image/svg+xml')
	assert.equal(svg.shown, null)
	assert.equal(svg.downloaded, 'b.txt')
	assert.equal((await open('b.pdf', 'application/xhtml+xml')).shown, null)
})

test('leaves everything else to Mail', async () => {
	const element = (props) => vue3(MESSAGE, { url: '/b', fileName: 'b.png', mime: 'image/png', ...props })
	for (const props of [{ canPreview: true }, { isImage: true }, { fileName: 'b.docx' }, { fileName: 'b.svg' }, { isCalendarEvent: true }, { fileName: 'constructor' }]) {
		assert.equal((await click(element(props))).handled, false)
	}
	assert.equal((await click(element({}), { onButton: true })).handled, false)
	assert.equal((await click({ selector: MESSAGE })).handled, false)
	assert.equal((await click({ selector: COMPOSER })).handled, false)
})

test('reports errors of the server', async () => {
	const result = await click(vue3(COMPOSER, chip, { modelValue: [saved] }), { status: 404 })
	assert.equal(result.shown, null)
	assert.match(result.alert, /HTTP 404/)
})
