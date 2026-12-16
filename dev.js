// Nur zum Testen am PC: startet den simulierten Verstärker und die Brücke zusammen.
process.env.MOCK_PORT = '30339';
process.env.AMP_HOST = '127.0.0.1';
process.env.AMP_PORT = '30339';
process.env.CONFIG_FILE = require('path').join(require('os').tmpdir(), 'nad-dev-config.json');
require('./mock-amp');
require('./server');
