const express = require('express');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use('/api/auth', require('./routes/auth'));
app.use('/api/infants', require('./routes/infants'));
app.use('/api/infants/:infantId/feedings', require('./routes/feedings'));
app.use('/api/infants/:infantId/predictions', require('./routes/predictions'));

// Global error handler
app.use((err, req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Formula Tracker running on http://localhost:${PORT}`));
