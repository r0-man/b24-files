<?php

declare(strict_types=1);

namespace CrmDownloadAll;

use Bitrix\Crm\Service\Container;
use Bitrix\Main\Engine\Response\Zip\Archive;
use Bitrix\Main\Engine\Response\Zip\EntryBuilder;
use Bitrix\Main\Error;
use Bitrix\Main\ErrorCollection;
use Bitrix\Main\Loader;

final class ArchiveDownloadService
{
	private const FIELD_NAME_PATTERN = '/^UF_[A-Z0-9_]+$/';

	private ErrorCollection $errors;

	public function __construct()
	{
		$this->errors = new ErrorCollection();
	}

	public function getErrors(): ErrorCollection
	{
		return $this->errors;
	}

	public function buildArchive(int $entityTypeId, int $entityId, string $fieldName): ?Archive
	{
		$context = $this->resolveContext($entityTypeId, $entityId, $fieldName);
		if ($context === null)
		{
			return null;
		}

		$archive = new Archive($this->buildArchiveName((string)($context['title'] ?? ''), $entityTypeId, $entityId));
		$entryBuilder = new EntryBuilder();
		$usedNames = [];

		foreach ($context['fileIds'] as $fileId)
		{
			$fileArray = \CFile::GetFileArray($fileId);
			if (!is_array($fileArray) || empty($fileArray['SRC']))
			{
				continue;
			}

			$entryName = $this->makeUniqueEntryName((string)($fileArray['ORIGINAL_NAME'] ?: $fileArray['FILE_NAME']), $usedNames);
			$entry = $entryBuilder->createFromFileArray($fileArray, $entryName);
			$archive->addEntry($entry);
		}

		if ($archive->isEmpty())
		{
			$this->addError('Не удалось подготовить файлы для архива.');
			return null;
		}

		return $archive;
	}

	public function getAvailability(int $entityTypeId, int $entityId, string $fieldName): ?array
	{
		$context = $this->resolveContext($entityTypeId, $entityId, $fieldName);
		if ($context === null)
		{
			return null;
		}

		$available = 0;
		foreach ($context['fileIds'] as $fileId)
		{
			if ($this->isAvailableFileArray(\CFile::GetFileArray($fileId)))
			{
				$available++;
			}
		}

		return [
			'total' => count($context['fileIds']),
			'available' => $available,
		];
	}

	private function resolveContext(int $entityTypeId, int $entityId, string $fieldName): ?array
	{
		$this->errors->clear();

		if (!$this->validateInput($entityTypeId, $entityId, $fieldName))
		{
			return null;
		}

		if (!Loader::includeModule('crm'))
		{
			$this->addError('Модуль CRM недоступен.');
			return null;
		}

		$factory = Container::getInstance()->getFactory($entityTypeId);
		if (!$factory)
		{
			$this->addError('Тип CRM-сущности не поддерживается.');
			return null;
		}

		$userPermissions = Container::getInstance()->getUserPermissions();
		if (!$userPermissions->checkReadPermissions($entityTypeId, $entityId))
		{
			$this->addError('Недостаточно прав для чтения CRM-сущности.');
			return null;
		}

		$userFields = $factory->getUserFields();
		$field = $userFields[$fieldName] ?? null;
		if (!$this->isFileField($field))
		{
			$this->addError('Поле не является файловым пользовательским полем.');
			return null;
		}

		$item = $factory->getItem($entityId);
		if (!$item)
		{
			$this->addError('CRM-сущность не найдена.');
			return null;
		}

		$fileIds = $this->normalizeFileIds($item->getData()[$fieldName] ?? null);
		if ($fileIds === [])
		{
			$this->addError('В поле нет файлов для скачивания.');
			return null;
		}

		$data = $item->getData();

		$title = (string)($data['TITLE'] ?? '');
		if ($title === '' && method_exists($item, 'getTitle'))
		{
			$title = (string)$item->getTitle();
		}

		return [
			'fileIds' => $fileIds,
			'title' => $title,
		];
	}

	private function validateInput(int $entityTypeId, int $entityId, string $fieldName): bool
	{
		if ($entityTypeId <= 0 || $entityId <= 0)
		{
			$this->addError('Некорректные параметры CRM-сущности.');
			return false;
		}

		if (!preg_match(self::FIELD_NAME_PATTERN, $fieldName))
		{
			$this->addError('Некорректный код поля.');
			return false;
		}

		return true;
	}

	private function isFileField($field): bool
	{
		return is_array($field)
			&& (($field['USER_TYPE_ID'] ?? null) === 'file');
	}

	private function isAvailableFileArray($fileArray): bool
	{
		if (!is_array($fileArray) || empty($fileArray['SRC']))
		{
			return false;
		}

		if (!empty($fileArray['HANDLER_ID']))
		{
			return true;
		}

		return is_file((string)($_SERVER['DOCUMENT_ROOT'] ?? '') . (string)$fileArray['SRC']);
	}

	/**
	 * @return int[]
	 */
	private function normalizeFileIds($value): array
	{
		if ($value === null || $value === false || $value === '')
		{
			return [];
		}

		$values = is_array($value) ? $value : [$value];
		$fileIds = [];

		foreach ($values as $fileId)
		{
			$fileId = (int)$fileId;
			if ($fileId > 0)
			{
				$fileIds[$fileId] = $fileId;
			}
		}

		return array_values($fileIds);
	}

	private function buildArchiveName(string $title, int $entityTypeId, int $entityId): string
	{
		$title = trim($title);
		if ($title === '')
		{
			$title = sprintf('crm_%d_%d', $entityTypeId, $entityId);
		}

		$title = preg_replace('/[\\\\\\/\\:\\*\\?\\"\\<\\>\\|]+/u', ' ', $title);
		$title = preg_replace('/\\s+/u', ' ', (string)$title);
		$title = trim((string)$title, " .\t\n\r\0\x0B");

		if ($title === '')
		{
			$title = sprintf('crm_%d_%d', $entityTypeId, $entityId);
		}

		return mb_substr($title, 0, 120) . '.zip';
	}

	private function makeUniqueEntryName(string $fileName, array &$usedNames): string
	{
		$fileName = trim($fileName) !== '' ? $fileName : 'file';
		$pathInfo = pathinfo($fileName);
		$baseName = $pathInfo['filename'] ?? $fileName;
		$extension = isset($pathInfo['extension']) && $pathInfo['extension'] !== '' ? '.' . $pathInfo['extension'] : '';
		$candidate = $baseName . $extension;
		$index = 2;

		while (isset($usedNames[mb_strtolower($candidate)]))
		{
			$candidate = sprintf('%s (%d)%s', $baseName, $index, $extension);
			$index++;
		}

		$usedNames[mb_strtolower($candidate)] = true;

		return $candidate;
	}

	private function addError(string $message): void
	{
		$this->errors->setError(new Error($message));
	}
}
