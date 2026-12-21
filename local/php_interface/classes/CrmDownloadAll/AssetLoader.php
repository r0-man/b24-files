<?php

declare(strict_types=1);

namespace CrmDownloadAll;

use Bitrix\Main\Context;
use Bitrix\Main\Loader;
use Bitrix\Main\Page\Asset;
use Bitrix\Main\UI\Extension;

final class AssetLoader
{
	public static function load(): void
	{
		if (PHP_SAPI === 'cli')
		{
			return;
		}

		if (!Loader::includeModule('crm'))
		{
			return;
		}

		$request = Context::getCurrent()->getRequest();
		if (!self::isCrmDetailsPage($request->getRequestedPage()) && !self::isCrmDetailsPage($request->getRequestUri()))
		{
			return;
		}

		Extension::load([
			'ui.buttons',
			'ui.icon-set.actions',
			'ui.notification',
		]);
		Asset::getInstance()->addJs('/local/js/crm-download-all/script.js');
		Asset::getInstance()->addCss('/local/js/crm-download-all/style.css');

	}

	private static function isCrmDetailsPage(string $path): bool
	{
		return preg_match('#^/crm/(lead|deal|contact|company)/details/\d+/#', $path) === 1
			|| preg_match('#^/crm/type/\d+/details/\d+/#', $path) === 1
			|| preg_match('#/type/\d+/details/\d+/#', $path) === 1;
	}

}
