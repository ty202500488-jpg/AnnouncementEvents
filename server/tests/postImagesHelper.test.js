const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MAX_POST_IMAGES,
    parsePostImagesPayload
} = require('../utils/postImagesHelper');

const SAMPLE_PNG_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('parsePostImagesPayload handles multiple base64 and URL images', () => {
    const res = parsePostImagesPayload({
        images: [SAMPLE_PNG_DATA_URL, 'https://example.com/photo2.jpg', SAMPLE_PNG_DATA_URL]
    });
    assert.equal(res.hasImagesField, true);
    assert.equal(res.error, undefined);
    assert.equal(res.items.length, 3);
    assert.ok(Buffer.isBuffer(res.items[0].buffer));
    assert.equal(res.items[0].mimeType, 'image/png');
    assert.equal(res.items[1].fallbackUrl, 'https://example.com/photo2.jpg');
});

test('parsePostImagesPayload enforces MAX_POST_IMAGES limit', () => {
    const tooMany = Array.from({ length: MAX_POST_IMAGES + 1 }, () => SAMPLE_PNG_DATA_URL);
    const res = parsePostImagesPayload({ images: tooMany });
    assert.ok(res.error);
});

test('parsePostImagesPayload remains backward compatible with legacy image_data', () => {
    const res = parsePostImagesPayload({ image_data: SAMPLE_PNG_DATA_URL });
    assert.equal(res.hasImagesField, true);
    assert.equal(res.error, undefined);
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].mimeType, 'image/png');
});
