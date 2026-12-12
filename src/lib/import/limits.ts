export const MAX_ZIP_ARCHIVE_BYTES = 25 * 1024 * 1024; // 25 MB compressed input
export const MAX_ZIP_ENTRIES = 100;
export const MAX_ZIP_ENTRY_SIZE = 2 * 1024 * 1024; // 2 MB per decompressed entry
export const MAX_ZIP_TOTAL_SIZE = 20 * 1024 * 1024; // 20 MB decompressed in total
export const MAX_ZIP_NAME_BYTES = 1024;
export const MAX_ZIP_CENTRAL_DIRECTORY_BYTES = 1024 * 1024;

export const MAX_TEXT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_TOTAL_IMPORT_BYTES = 25 * 1024 * 1024;
export const MAX_IMPORT_FILES = 50;
export const MAX_JSON_MESSAGES = 10_000;
export const MAX_HTML_MESSAGES = 10_000;
export const MAX_HTML_TAG_TOKENS = 200_000;
export const MAX_PARTICIPANTS = 100;
export const MAX_ATTACHMENTS = 500;
export const MAX_ATTACHMENT_ID_CHARS = 256;
export const MAX_ATTACHMENT_NAME_CHARS = 256;
export const MAX_MESSAGE_CHARS = 100_000;
