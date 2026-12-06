'use strict';

// CommonJS entry shipped ready to run in Creator's own Node environment.
// Register only for WeChat; web/native build outputs are outside this hook.
exports.configs = {
    wechatgame: {
        hooks: './hooks.js',
    },
};
