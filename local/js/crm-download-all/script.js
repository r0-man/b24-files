(function() {
	'use strict';

	var ENDPOINT = '/local/tools/crm.download.all/download.php';
	var BUTTON_ATTRIBUTE = 'data-crm-download-all-button';
	var FIELD_ATTRIBUTE = 'data-crm-download-all-field';
	var GROUP_ATTRIBUTE = 'data-crm-download-all-group';
	var HIDDEN_FIT_WIDTH_ATTRIBUTE = 'data-crm-download-all-hidden-fit-width';
	var FIT_WIDTH_MODE_TITLE = 'По ширине';
	var VIEW_MODE_TITLES = ['Плитка', 'Список', 'По ширине'];
	var ENTITY_TYPE_IDS = {
		lead: 1,
		deal: 2,
		contact: 3,
		company: 4
	};
	var scanTimer = null;
	var availabilityByField = {};

	function parseContext()
	{
		var path = window.location.pathname;
		var dynamicMatch = path.match(/\/type\/(\d+)\/details\/(\d+)\//);
		if (dynamicMatch)
		{
			return {
				entityTypeId: parseInt(dynamicMatch[1], 10),
				entityId: parseInt(dynamicMatch[2], 10)
			};
		}

		var classicMatch = path.match(/^\/crm\/(lead|deal|contact|company)\/details\/(\d+)\//);
		if (!classicMatch)
		{
			return null;
		}

		return {
			entityTypeId: ENTITY_TYPE_IDS[classicMatch[1]],
			entityId: parseInt(classicMatch[2], 10)
		};
	}

	function readFileLink(link, pageContext)
	{
		try
		{
			var url = new URL(link.getAttribute('href'), window.location.origin);
			var fieldName = url.searchParams.get('fieldName');
			if (url.origin !== window.location.origin || !fieldName)
			{
				return null;
			}

			var context = pageContext;
			if (url.pathname === '/bitrix/services/main/ajax.php'
				&& url.searchParams.get('action') === 'crm.controller.item.getFile')
			{
				var entityTypeId = url.searchParams.get('entityTypeId');
				var entityId = url.searchParams.get('id');
				if (!/^[1-9]\d*$/.test(entityTypeId) || !/^[1-9]\d*$/.test(entityId)
					|| !Number.isSafeInteger(Number(entityTypeId)) || !Number.isSafeInteger(Number(entityId)))
				{
					return null;
				}
				context = {entityTypeId: Number(entityTypeId), entityId: Number(entityId)};
			}
			else if (!url.pathname.endsWith('/show_file.php') || !context || !context.entityTypeId || !context.entityId)
			{
				return null;
			}

			return {
				context: context,
				fieldName: fieldName,
				key: getAvailabilityKey(context, fieldName),
				fileKey: url.searchParams.get('fileId') || url.href
			};
		}
		catch (error)
		{
			return null;
		}
	}

	function hasViewModeButtons(node)
	{
		var controls = Array.prototype.slice.call(node.querySelectorAll('button, [role="button"], a'));

		return VIEW_MODE_TITLES.every(function(title) {
			return controls.some(function(control) {
				return (control.textContent || '').trim() === title;
			});
		});
	}

	function hasFieldLink(node, groupKey, pageContext)
	{
		return Array.prototype.slice.call(node.querySelectorAll('a[href*="fieldName="]'))
			.some(function(link) {
				var reference = readFileLink(link, pageContext);
				return reference && reference.key === groupKey;
			});
	}

	function findFieldRoot(link, groupKey, pageContext)
	{
		var widget = link.closest('.main-file-field-selectable-view');
		if (widget)
		{
			return hasViewModeButtons(widget) ? widget : null;
		}

		var node = link.parentElement;
		var maxDepth = 14;

		while (node && maxDepth > 0)
		{
			if (hasViewModeButtons(node) && hasFieldLink(node, groupKey, pageContext))
			{
				return node;
			}

			node = node.parentElement;
			maxDepth--;
		}

		return null;
	}

	function findControlsContainer(root)
	{
		var controls = Array.prototype.slice.call(root.querySelectorAll('button, [role="button"], a'))
			.filter(function(control) {
				return VIEW_MODE_TITLES.indexOf((control.textContent || '').trim()) !== -1;
			});

		if (controls.length < VIEW_MODE_TITLES.length)
		{
			return null;
		}

		var container = controls[controls.length - 1].parentElement;
		while (container && container !== root)
		{
			if (hasViewModeButtons(container))
			{
				return container;
			}

			container = container.parentElement;
		}

		return controls[controls.length - 1].parentElement;
	}

	function hideFitWidthButton(root)
	{
		Array.prototype.slice.call(
			root.querySelectorAll('button[data-editor-control-type="button"].ui-btn-icon-image')
		).forEach(function(button) {
			if ((button.textContent || '').trim() !== FIT_WIDTH_MODE_TITLE)
			{
				return;
			}

			button.hidden = true;
			button.style.setProperty('display', 'none', 'important');
			button.setAttribute('aria-hidden', 'true');
			button.setAttribute('tabindex', '-1');
			button.setAttribute(HIDDEN_FIT_WIDTH_ATTRIBUTE, 'Y');
		});
	}

	function buildDownloadUrl(context, fieldName)
	{
		var params = new URLSearchParams();
		params.set('entityTypeId', String(context.entityTypeId));
		params.set('entityId', String(context.entityId));
		params.set('fieldName', fieldName);
		params.set('sessid', BX.bitrix_sessid());

		return ENDPOINT + '?' + params.toString();
	}

	function buildCheckUrl(context, fieldName)
	{
		var params = new URLSearchParams();
		params.set('entityTypeId', String(context.entityTypeId));
		params.set('entityId', String(context.entityId));
		params.set('fieldName', fieldName);
		params.set('sessid', BX.bitrix_sessid());
		params.set('check', 'Y');

		return ENDPOINT + '?' + params.toString();
	}

	function createButton(context, fieldName)
	{
		var button = document.createElement('a');
		button.className = 'ui-btn --air ui-btn-sm --style-plain-no-accent ui-btn-no-caps ui-btn-icon-download ui-icon-set__scope --with-left-icon crm-download-all-button';
		button.href = buildDownloadUrl(context, fieldName);
		button.setAttribute(BUTTON_ATTRIBUTE, 'Y');
		button.setAttribute(FIELD_ATTRIBUTE, fieldName);
		button.setAttribute(GROUP_ATTRIBUTE, getAvailabilityKey(context, fieldName));
		button.setAttribute('title', 'Скачать все файлы поля архивом');
		button.setAttribute('data-crm-download-all-check-url', buildCheckUrl(context, fieldName));

		var text = document.createElement('span');
		text.className = 'ui-btn-text';

		var innerText = document.createElement('span');
		innerText.className = 'ui-btn-text-inner';
		innerText.textContent = 'Скачать всё';

		text.appendChild(innerText);
		button.appendChild(text);

		button.addEventListener('click', function(event) {
			event.preventDefault();
			event.stopPropagation();
			checkAndDownload(button);
		});

		return button;
	}

	function getAvailabilityKey(context, fieldName)
	{
		return [context.entityTypeId, context.entityId, fieldName].join(':');
	}

	function loadAvailability(context, fieldName, fileSet)
	{
		var key = getAvailabilityKey(context, fieldName);
		var cached = availabilityByField[key];
		if (cached && cached.fileSet === fileSet)
		{
			return cached;
		}

		var state = {fileSet: fileSet, success: false, total: 0};
		availabilityByField[key] = state;

		function finish(response)
		{
			if (availabilityByField[key] !== state)
			{
				return;
			}

			if (response && response.success === true)
			{
				state.success = true;
				state.total = response.total;
			}
			scheduleScan();
		}

		BX.ajax({
			url: buildCheckUrl(context, fieldName),
			method: 'GET',
			dataType: 'json',
			onsuccess: finish,
			onfailure: function() { finish(null); }
		});

		return state;
	}

	function checkAndDownload(button)
	{
		if (button.classList.contains('ui-btn-wait'))
		{
			return;
		}

		button.classList.add('ui-btn-wait');
		BX.ajax({
			url: button.getAttribute('data-crm-download-all-check-url'),
			method: 'GET',
			dataType: 'json',
			onsuccess: function(response) {
				button.classList.remove('ui-btn-wait');
				if (!response || response.success !== true)
				{
					showError(response && response.error ? response.error : 'Архив недоступен.');
					return;
				}

				if (parseInt(response.available, 10) <= 0)
				{
					showError('В поле есть записи о файлах, но физически доступных файлов нет.');
					return;
				}

				startDownload(button.href);
			},
			onfailure: function() {
				button.classList.remove('ui-btn-wait');
				showError('Не удалось проверить файлы перед скачиванием.');
			}
		});
	}

	function showError(message)
	{
		if (BX.UI && BX.UI.Notification && BX.UI.Notification.Center)
		{
			BX.UI.Notification.Center.notify({
				content: BX.util.htmlspecialchars(message),
				autoHideDelay: 5000
			});
			return;
		}

		window.alert(message);
	}

	function startDownload(url)
	{
		var downloadUrl = new URL(url, window.location.origin);
		downloadUrl.searchParams.set('_ts', String(Date.now()));

		var frame = document.querySelector('iframe[data-crm-download-all-download-frame="Y"]');
		if (!frame)
		{
			frame = document.createElement('iframe');
			frame.setAttribute('data-crm-download-all-download-frame', 'Y');
			frame.className = 'crm-download-all-download-frame';
			document.body.appendChild(frame);
		}

		frame.setAttribute('src', downloadUrl.toString());
	}

	function updateWidget(context, fieldName, root, availability)
	{
		hideFitWidthButton(root);

		if (!availability.success || !(parseInt(availability.total, 10) > 0))
		{
			return null;
		}

		var groupKey = getAvailabilityKey(context, fieldName);
		var button = root.querySelector('[' + GROUP_ATTRIBUTE + '="' + CSS.escape(groupKey) + '"]');
		if (button)
		{
			return button;
		}

		var controlsContainer = findControlsContainer(root);
		if (!controlsContainer)
		{
			return null;
		}

		button = createButton(context, fieldName);
		controlsContainer.appendChild(button);
		return button;
	}

	function scan()
	{
		if (!window.BX || typeof BX.bitrix_sessid !== 'function')
		{
			return;
		}

		var pageContext = parseContext();
		var links = document.querySelectorAll('a[href*="fieldName="]');
		var fields = new Map();
		links.forEach(function(link) {
			var reference = readFileLink(link, pageContext);
			if (!reference)
			{
				return;
			}

			var root = findFieldRoot(link, reference.key, pageContext);
			if (!root)
			{
				return;
			}

			var field = fields.get(reference.key);
			if (!field)
			{
				field = {context: reference.context, name: reference.fieldName, widgets: new Set(), fileKeys: new Set()};
				fields.set(reference.key, field);
			}
			field.widgets.add(root);
			field.fileKeys.add(reference.fileKey);
		});

		var activeButtons = new Set();
		fields.forEach(function(field) {
			// The same owner's field can be rendered in several tabs.
			var fileSet = JSON.stringify(Array.from(field.fileKeys).sort());
			var availability = loadAvailability(field.context, field.name, fileSet);
			field.widgets.forEach(function(root) {
				var button = updateWidget(field.context, field.name, root, availability);
				if (button)
				{
					activeButtons.add(button);
				}
			});
		});
		document.querySelectorAll('[' + BUTTON_ATTRIBUTE + '="Y"]').forEach(function(button) {
			if (!activeButtons.has(button))
			{
				button.remove();
			}
		});
	}

	function scheduleScan()
	{
		clearTimeout(scanTimer);
		scanTimer = setTimeout(scan, 200);
	}

	BX.ready(function() {
		scan();

		if (window.MutationObserver)
		{
			var observer = new MutationObserver(scheduleScan);
			observer.observe(document.body, {
				childList: true,
				subtree: true
			});
		}

		BX.addCustomEvent('BX.Crm.EntityEditor:onInit', scheduleScan);
		BX.addCustomEvent('BX.UI.EntityEditorSection:onLayout', scheduleScan);
	});
})();
