import path from 'path';

let chalk;
import {spawnSync} from 'cross-spawn';
import fs from 'fs-extra';
import {readdirpPromise} from 'readdirp';
import * as url from 'url';

const env = {
	ILIB_BASE_PATH: '/framework/ilib',
	ILIB_ASSET_CREATE: 'false',
	SIMPLE_CSS_IDENT: 'true',
	BROWSERSLIST: 'Chrome 132'
};

function findViews (base) {
	return readdirpPromise(path.join('tests', base, 'apps'), {
		fileFilter: (entry) => entry.basename.endsWith('-View.js')
	});
}

// eslint-disable-next-line no-shadow
const __dirname = path.dirname(url.fileURLToPath(import.meta.url));

function buildApps (base) {
	if (process.argv.includes('--skip-build')) return;
	console.log('Building content:\n');

	return import('chalk')
		.then(({default: _chalk}) => {
			chalk = _chalk;
			if (!process.argv.includes('--skip-enact')) {
				epack({
					file: {basename: 'Enact framework bundle', fullPath: 'framework'},
					opts: [
						'pack',
						'--output',
						path.join('tests', base, 'dist', 'framework'),
						'--framework',
						'--externals-polyfill',
						process.argv.includes('--no-animation') ? '--no-animation' : null
					]
				});
			}
		})
		.then(() => {
			if (!process.argv.includes('--skip-ilib')) {
				const ilibDist = path.join('tests', base, 'dist', 'framework', 'ilib');
				if (!fs.existsSync(ilibDist)) {
					fs.mkdirSync(ilibDist);
				}
				process.stdout.write('\tiLib locale data... ');
				return fs.copy(
					path.join('node_modules', 'ilib', 'locale'),
					path.join(ilibDist, 'locale')
				).then(() => {
					if (process.stdout.isTTY) {
						clearLine();
						process.stdout.write(chalk.green('\t✔ ') + 'iLib locale data\n');
					} else {
						process.stdout.write('DONE\n');
					}
				});
			}
		})
		.then(() => {
			if (!process.argv.includes('--skip-tests')) {
				return findViews(base).then(files => (
					files.forEach(file => (
						epack({
							file,
							opts: [
								'pack',
								'--entry',
								path.join(__dirname, '..', base, 'index.js'),
								'--output',
								path.join('tests', base, 'dist', path.basename(file.fullPath, '.js')),
								'--externals',
								'tests/' + base + '/dist/framework',
								'--externals-polyfill'
							]
						})
					))
				));
			}
		})
		.then(() => {
			if (base.includes('screenshot')) {
				const distUtils = path.join('tests', base, 'dist', 'utils'),
					redistSrc = path.join(__dirname, '..', 'screenshot', 'utils', 'redist');

				if (!fs.existsSync(distUtils)) {
					fs.mkdirSync(distUtils);
				}

				return fs.copy(redistSrc, distUtils);
			}
		})
		.catch(err => {
			console.error(chalk.red('Build failed:'));
			console.error();
			console.error(err.message);
			process.exit(1);
		});
}

function clearLine () {
	process.stdout.clearLine();
	process.stdout.cursorTo(0);
}

// WebdriverIO adds `--import <tsx loader>` to NODE_OPTIONS, which is inherited by child processes. The tsx hook
// compiles required ES modules to CommonJS, which breaks ESM-only packages with an `import`-only `exports` map
// (e.g. @eslint-react/eslint-plugin used by eslint-config-enact). Enact builds do not need tsx, so drop it.
function getNodeOptions () {
	const nodeOptions = (process.env.NODE_OPTIONS || '').replace(/--(?:import|loader)[= ]+\S*tsx\S*/g, '').trim();
	return nodeOptions || null;
}

function epack ({file, opts}) {
	process.stdout.write('\t' + path.basename(file.basename, '.js') + '... ');
	const nodeOptions = getNodeOptions();
	const processEnv = {...process.env};
	delete processEnv.NODE_OPTIONS;

	const result = spawnSync('enact', opts, {
		cwd: process.cwd(),
		env: {
			...processEnv,
			...(nodeOptions ? {NODE_OPTIONS: nodeOptions} : {}),
			...env,
			ILIB_CONTEXT: path.dirname(file.fullPath),
			ENACT_ALIAS: JSON.stringify({UI_TEST_APP_ENTRY: file.fullPath}),
			PUBLIC_URL: '/' + path.basename(file.fullPath, '.js')
		},
		encoding: 'utf8'
	});
	if (result.status === 0) {
		if (process.stdout.isTTY) {
			clearLine();
			process.stdout.write(chalk.green('\t✔ ') + path.basename(file.basename, '.js') + '\n');
		} else {
			process.stdout.write('DONE\n');
		}
	} else {
		let err = '';
		if (result.stdout) {
			err += result.stdout.split(/\n+/).slice(2).join('\n');
		}
		if (result.stderr) err += '\n' + result.stderr;

		if (process.stdout.isTTY) {
			clearLine();
			process.stdout.write(chalk.red('\t✖ ') + path.basename(file.basename, '.js') + '\n\n');
		} else {
			process.stdout.write('ERROR\n\n');
		}
		throw new Error(err || 'Unknown error');
	}
}

export default buildApps;
const modulePath = url.fileURLToPath(import.meta.url);
if (process.argv[1] === modulePath) buildApps();
