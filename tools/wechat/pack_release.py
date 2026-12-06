"""无损压缩并归档微信小游戏；绑定包须显式指定模式及原始项目身份配置。"""
import argparse
import ctypes
import ctypes.util
from functools import lru_cache
import io
import hashlib
import json
import os
from pathlib import Path
import re
import struct
import subprocess
import tempfile
import zipfile
import zlib

from PIL import Image


def chunks(data):
    pos = 8
    while pos < len(data):
        length = struct.unpack_from('>I', data, pos)[0]
        end = pos + 12 + length
        if end > len(data):
            raise ValueError('PNG 数据不完整')
        yield data[pos + 4:pos + 8], data[pos:end]
        pos = end


def replace_data_chunks(original, encoded):
    source = list(chunks(original))
    fresh = list(chunks(encoded))
    if source[0] != fresh[0]:
        return original
    result = bytearray(original[:8])
    replaced = False
    for name, content in source:
        if name == b'IDAT':
            if not replaced:
                result.extend(b''.join(part for tag, part in fresh if tag == b'IDAT'))
                replaced = True
        else:
            result.extend(content)
    return bytes(result)


@lru_cache(maxsize=1)
def _libdeflate():
    """Optional system encoder; Pillow remains available on other platforms."""
    try:
        name = ctypes.util.find_library('deflate')
        if not name:
            return None
        lib = ctypes.CDLL(name)
        lib.libdeflate_alloc_compressor.argtypes = [ctypes.c_int]
        lib.libdeflate_alloc_compressor.restype = ctypes.c_void_p
        lib.libdeflate_zlib_compress_bound.argtypes = [ctypes.c_void_p, ctypes.c_size_t]
        lib.libdeflate_zlib_compress_bound.restype = ctypes.c_size_t
        lib.libdeflate_zlib_compress.argtypes = [ctypes.c_void_p, ctypes.c_void_p,
                                               ctypes.c_size_t, ctypes.c_void_p,
                                               ctypes.c_size_t]
        lib.libdeflate_zlib_compress.restype = ctypes.c_size_t
        lib.libdeflate_free_compressor.argtypes = [ctypes.c_void_p]
        lib.libdeflate_free_compressor.restype = None
        return lib
    except (OSError, AttributeError):
        return None


def _recompress_idat(data):
    """Recompress existing scanlines without changing pixels or PNG metadata."""
    lib = _libdeflate()
    if lib is None:
        return data
    source = list(chunks(data))
    compressed = b''.join(part[8:-4] for tag, part in source if tag == b'IDAT')
    raw = zlib.decompress(compressed)
    compressor = lib.libdeflate_alloc_compressor(12)
    if not compressor:
        return data
    try:
        capacity = lib.libdeflate_zlib_compress_bound(compressor, len(raw))
        output = ctypes.create_string_buffer(capacity)
        size = lib.libdeflate_zlib_compress(compressor, raw, len(raw), output, capacity)
        if not size:
            raise ValueError('PNG IDAT 无损压缩失败')
        encoded = output.raw[:size]
    finally:
        lib.libdeflate_free_compressor(compressor)
    if zlib.decompress(encoded) != raw:
        raise ValueError('PNG 扫描线在压缩后发生变化')
    idat = (struct.pack('>I', len(encoded)) + b'IDAT' + encoded
            + struct.pack('>I', zlib.crc32(b'IDAT' + encoded) & 0xffffffff))
    result = bytearray(data[:8])
    replaced = False
    for tag, part in source:
        if tag == b'IDAT':
            if not replaced:
                result.extend(idat)
                replaced = True
        else:
            result.extend(part)
    return bytes(result)


def png_encoder_description():
    return ('Pillow optimize + libdeflate level 12; best original/Pillow scanlines'
            if _libdeflate() is not None else 'Pillow optimize; libdeflate unavailable')


def optimize(file):
    original = file.read_bytes()
    with Image.open(io.BytesIO(original)) as image:
        encoded = io.BytesIO()
        image.save(encoded, format='PNG', optimize=True, compress_level=9)
        result = replace_data_chunks(original, encoded.getvalue())
        result = min((original, result), key=len)
        result = min((result, _recompress_idat(result), _recompress_idat(original)), key=len)
        if len(result) >= len(original):
            return 0
        if ([part for tag, part in chunks(result) if tag != b'IDAT']
                != [part for tag, part in chunks(original) if tag != b'IDAT']):
            raise ValueError('PNG 非 IDAT 数据块发生变化 ' + file.name)
        with Image.open(io.BytesIO(result)) as check:
            if image.mode != check.mode or image.size != check.size or image.tobytes() != check.tobytes():
                raise ValueError('导出纹理像素发生变化 ' + file.name)
    with tempfile.NamedTemporaryFile(dir=file.parent, delete=False) as pending:
        pending.write(result)
    try:
        os.replace(pending.name, file)
    finally:
        Path(pending.name).unlink(missing_ok=True)
    return len(original) - len(result)


def validate_identity(config, app_id_mode, expected_project_config):
    if not isinstance(config, dict) or config.get('compileType') != 'game':
        raise ValueError('项目配置不是微信小游戏')
    if not isinstance(config.get('projectname'), str) or not config['projectname'].strip():
        raise ValueError('项目名称缺失')
    if app_id_mode == 'tourist':
        if expected_project_config is not None or config.get('appid') != 'touristappid':
            raise ValueError('默认只归档游客包；绑定包须显式选择 bound 并提供原始 project.config.json')
        return
    if app_id_mode != 'bound' or expected_project_config is None:
        raise ValueError('绑定归档必须指定 bound 及原始 project.config.json')
    expected = json.loads(expected_project_config.read_text(encoding='utf-8-sig'))
    if not isinstance(expected, dict) or expected.get('compileType') != 'game':
        raise ValueError('原始身份配置不是微信小游戏')
    appid = expected.get('appid')
    if not isinstance(appid, str) or not re.fullmatch(r'wx[0-9a-fA-F]{16}', appid) or hashlib.sha256(appid.encode()).hexdigest() == 'f7d04fb3a80b08dedbbc8c5129f468e320615941c98bfd187a445342c853eae7':
        raise ValueError('原始身份配置须为真实格式的小游戏 AppID，不能使用测试 ID')
    if config.get('appid') != appid or config.get('projectname') != expected.get('projectname'):
        raise ValueError('导出包身份与原始 project.config.json 不一致')


def pack(build, output, audit, *, app_id_mode='tourist', expected_project_config=None, local_limit_mib=20):
    build = build.resolve(strict=True)
    output = output.resolve()
    audit = audit.resolve()
    if build in output.parents or output.suffix.lower() != '.zip':
        raise ValueError('压缩包请放在构建目录外')
    if build in audit.parents or audit == output:
        raise ValueError('检查报告须单独放在构建目录外')
    if output.exists() or audit.exists():
        raise ValueError('输出或报告已存在，请使用新的版本文件名')
    if local_limit_mib not in (20, 30):
        raise ValueError('本地总包预检预算只能选择 20 或 30 MiB')
    config_bytes = (build / 'project.config.json').read_bytes()
    config = json.loads(config_bytes.decode('utf-8-sig'))
    validate_identity(config, app_id_mode, expected_project_config)
    if not (build/'subpackages/resources/game.js').is_file() or not (build/'game.js').is_file():
        raise ValueError('微信游戏主入口或本地资源分包入口缺失')
    textures = sorted(file for file in (build / 'subpackages').rglob('*.png')
                      if 'native' in file.relative_to(build).parts
                      and not any(part.startswith('.') for part in file.relative_to(build).parts))
    savings = [optimize(file) for file in textures]
    reduction = sum(savings)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as temp:
        pending = Path(temp.name)
    try:
        with zipfile.ZipFile(pending, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            for file in sorted(build.rglob('*')):
                relative = file.relative_to(build)
                if file.is_file() and not any(part.startswith('.') for part in relative.parts):
                    if file.name != 'project.private.config.json' and file.suffix not in {'.log','.map'}:
                        archive.write(file, relative.as_posix())
        with zipfile.ZipFile(pending) as archive:
            if archive.testzip():
                raise ValueError('打包校验失败')
            if not {'game.js','game.json','project.config.json'}.issubset(archive.namelist()):
                raise ValueError('缺少主入口')
            if archive.read('project.config.json') != config_bytes:
                raise ValueError('归档改变了原始项目身份配置')
        # 从将交付的 ZIP 解压验证，报告反映真实包内容。Node 的 UTF-8 输出直接按字节解析。
        project = Path(__file__).resolve().parents[2]
        with tempfile.TemporaryDirectory() as unpacked, zipfile.ZipFile(pending) as archive:
            archive.extractall(unpacked)
            command = ['node', str(project/'tests/integration/wechat-export.mjs'), '--build', unpacked,
                       '--missions', str(project/'assets/resources/missions.json'), '--release',
                       '--app-id-mode', app_id_mode, '--local-limit-mib', str(local_limit_mib)]
            if expected_project_config is not None:
                command.extend(['--expected-project-config', str(expected_project_config.resolve(strict=True))])
            verification = subprocess.run(command, capture_output=True, encoding='utf-8')
            if verification.returncode:
                raise ValueError('交付 ZIP 预检未通过：' + verification.stderr.strip())
            report = json.loads(verification.stdout)
            if report.get('result') != 'passed' or report.get('projectName') != config['projectname']:
                raise ValueError('导入包项目校验失败')
            report['textureOptimization'] = {
                'format': 'PNG IDAT only', 'filesScanned': len(textures),
                'filesChanged': sum(saved > 0 for saved in savings), 'bytesSaved': reduction,
                'encoder': png_encoder_description(),
                'pixelVerification': '每张改写图片的模式、尺寸、像素完全一致；保留原始非 IDAT 数据块',
                'jpegPolicy': 'unchanged',
            }
        os.replace(pending, output)
        audit.parent.mkdir(parents=True, exist_ok=True)
        audit.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    finally:
        pending.unlink(missing_ok=True)
    print(f'扫描 {len(textures)} 张 PNG，{sum(saved > 0 for saved in savings)} 张经逐像素校验后改写，节省 {reduction:,} 字节。')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path)
    parser.add_argument('zip', type=Path)
    parser.add_argument('--audit', type=Path, required=True)
    parser.add_argument('--app-id-mode', choices=('tourist', 'bound'), default='tourist')
    parser.add_argument('--expected-project-config', type=Path)
    parser.add_argument('--local-limit-mib', type=int, choices=(20, 30), default=20,
                        help='显式本地总包预检预算；不代表微信账号实际额度已经确认')
    args = parser.parse_args()
    pack(args.build, args.zip, args.audit, app_id_mode=args.app_id_mode,
         expected_project_config=args.expected_project_config, local_limit_mib=args.local_limit_mib)
