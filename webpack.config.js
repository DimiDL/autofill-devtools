// webpack.config.js
import path from 'path';
import { fileURLToPath } from 'url';
import CopyPlugin from 'copy-webpack-plugin';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default {
  mode: 'production',
  entry: {
    'content-script': './extension/content/content-script.entry.js',
  },
  output: {
    path: path.resolve(__dirname, 'extension/content'),
    filename: 'content-script.js',
  },
  resolve: {
    fallback: {
      fs: false,
      path: false,
      util: false,
    },
  },
  plugins: [
    new CopyPlugin({
      patterns: [
        { from: 'node_modules/tesseract.js/dist/tesseract.min.js',       to: 'libs/tesseract/' },
        { from: 'node_modules/tesseract.js/dist/worker.min.js',          to: 'libs/tesseract/' },
        { from: 'node_modules/tesseract.js-core/tesseract-core.js', to: 'libs/tesseract/' },
        { from: 'node_modules/tesseract.js-core/tesseract-core.wasm.js', to: 'libs/tesseract/' },
        { from: 'node_modules/tesseract.js-core/tesseract-core.wasm',    to: 'libs/tesseract/' },
        { from: 'assets/tessdata/*', to: 'libs/tesseract/lang/[name][ext]' }
      ]
    })
  ]
};
