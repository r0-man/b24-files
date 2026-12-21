<?php

declare(strict_types=1);

require_once __DIR__ . '/classes/CrmDownloadAll/AssetLoader.php';

\Bitrix\Main\EventManager::getInstance()->addEventHandler(
    'main',
    'OnBeforeProlog',
    [\CrmDownloadAll\AssetLoader::class, 'load']
);
