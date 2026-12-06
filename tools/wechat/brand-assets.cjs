'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');
const { jpegDimensions } = require('./jpeg-derivatives.cjs');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function verifyBrandCache(project, required = false) {
    const file = path.join(project, 'tools/wechat/brand-cache.json');
    if (!fs.existsSync(file)) { assert.ok(!required, '缺少V6.1品牌首屏纹理登记'); return null; }
    const bytes = fs.readFileSync(file), data = JSON.parse(bytes);
    assert.equal(data.kind, 'v61-first-screen-texture-tier'); assert.equal(data.version, 2);
    assert.deepEqual(data.files.map(row => row.file), ['brand-art.jpg', 'brand-title.png', 'brand-ui.png']);
    const sources = ['art/v61-reference/loading/loading-scenery.png', 'assets/ui-v61/brand-title.png', 'assets/ui-v61/reference-controls.png'];
    const verified = data.files.map((row, index) => {
        assert.equal(row.source, sources[index]);
        assert.equal(sha(fs.readFileSync(path.join(project, row.source))), row.sourceSHA256, '首屏原图身份改变');
        const image = fs.readFileSync(path.join(project, 'build-templates/wechatgame', row.file));
        assert.equal(sha(image), row.sha256, '首屏派生图片身份改变'); assert.equal(image.length, row.bytes);
        if (index === 0) {
            const actual = jpegDimensions(image); assert.equal(actual.width, 576); assert.equal(actual.height, 1248);
            assert.equal(row.width, actual.width); assert.equal(row.height, actual.height);
        } else {
            assert.ok(image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])));
            assert.equal(image.readUInt32BE(16), index===1?1024:768); assert.equal(image.readUInt32BE(20), index===1?384:512);
            assert.equal(row.width,image.readUInt32BE(16));assert.equal(row.height,image.readUInt32BE(20));
            assert.equal(row.sha256, row.sourceSHA256, '首屏Logo和控件必须复用已登记图片');
        }
        return { file: row.file, bytes: row.bytes, sha256: row.sha256, width: row.width, height: row.height };
    });
    return { kind: data.kind, manifestSHA256: sha(bytes), files: verified, sourceArtworkPreserved: true, sharedNativeControlAtlas: true, flattenedUIScreen: false };
}
module.exports = { verifyBrandCache };
