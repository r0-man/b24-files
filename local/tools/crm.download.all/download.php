<?php

declare(strict_types=1);

define('STOP_STATISTICS', true);
define('NO_KEEP_STATISTIC', true);
define('PUBLIC_AJAX_MODE', true);

require_once($_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/include/prolog_before.php');

use Bitrix\Main\Context;
use CrmDownloadAll\ArchiveDownloadService;

require_once($_SERVER['DOCUMENT_ROOT'] . '/local/php_interface/classes/CrmDownloadAll/ArchiveDownloadService.php');

function crmDownloadAllError(string $message, int $status = 400): void
{
	http_response_code($status);
	header('Content-Type: text/plain; charset=UTF-8');
	echo $message;
	require_once($_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/include/epilog_after.php');
	exit;
}

$request = Context::getCurrent()->getRequest();

if ($request->getRequestMethod() !== 'GET')
{
	crmDownloadAllError('Метод запроса не поддерживается.', 405);
}

if (!check_bitrix_sessid())
{
	crmDownloadAllError('Сессия недействительна. Обновите страницу и повторите скачивание.', 403);
}

$service = new ArchiveDownloadService();

if ((string)$request->getQuery('check') === 'Y')
{
	$availability = $service->getAvailability(
		(int)$request->getQuery('entityTypeId'),
		(int)$request->getQuery('entityId'),
		(string)$request->getQuery('fieldName')
	);

	header('Content-Type: application/json; charset=UTF-8');
	if ($availability === null)
	{
		$error = $service->getErrors()->current();
		echo json_encode([
			'success' => false,
			'error' => $error ? $error->getMessage() : 'Архив недоступен.',
		], JSON_UNESCAPED_UNICODE);
	}
	else
	{
		echo json_encode([
			'success' => true,
			'total' => $availability['total'],
			'available' => $availability['available'],
		], JSON_UNESCAPED_UNICODE);
	}

	require_once($_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/include/epilog_after.php');
	exit;
}

$archive = $service->buildArchive(
	(int)$request->getQuery('entityTypeId'),
	(int)$request->getQuery('entityId'),
	(string)$request->getQuery('fieldName')
);

if (!$archive)
{
	$error = $service->getErrors()->current();
	crmDownloadAllError($error ? $error->getMessage() : 'Архив недоступен.', 400);
}

$archive->send();
require_once($_SERVER['DOCUMENT_ROOT'] . '/bitrix/modules/main/include/epilog_after.php');
exit;
