// dev-server.js - Zero-dependency local dev server for PECK Fitness
// Serves static files, clean URLs (/train, /assistant, /blog, /blog/:slug),
// SEO crawler files (/sitemap.xml, /robots.txt, /llms.txt), and API endpoints.

const http = require('http');
const fs = require('fs');
const path = require('path');

// Load environment variables from .env.local if present
const envPath = path.join(__dirname, '.env.local');
if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, 'utf8');
  envContent.split(/\r?\n/).forEach((line) => {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('#')) {
      const idx = trimmed.indexOf('=');
      if (idx !== -1) {
        const k = trimmed.slice(0, idx).trim();
        const v = trimmed.slice(idx + 1).trim();
        process.env[k] = v;
      }
    }
  });
}

const chatHandler = require('./api/chat.js');
const authHandler = require('./api/auth.js');
const dailySeoHandler = require('./api/cron/daily-seo.js');
const PORT = process.env.PORT || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=UTF-8',
  '.css': 'text/css; charset=UTF-8',
  '.js': 'application/javascript; charset=UTF-8',
  '.json': 'application/json; charset=UTF-8',
  '.xml': 'application/xml; charset=UTF-8',
  '.txt': 'text/plain; charset=UTF-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  // Adapter for Express/Vercel res.status().json()
  res.status = (code) => {
    res.statusCode = code;
    return {
      json: (data) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(data));
      }
    };
  };

  // API Routes
  if (pathname === '/api/cron/daily-seo') {
    dailySeoHandler(req, res);
    return;
  }

  if (pathname === '/api/chat' || pathname.startsWith('/api/auth')) {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      try {
        req.body = body ? JSON.parse(body) : {};
      } catch {
        req.body = {};
      }

      if (pathname === '/api/chat') {
        chatHandler(req, res);
      } else {
        if (pathname === '/api/auth/send-code') req.body.action = 'send-code';
        if (pathname === '/api/auth/verify-code') req.body.action = 'verify-code';
        authHandler(req, res);
      }
    });
    return;
  }

  // Static File & Clean URL Resolution
  let filePath = path.join(__dirname, pathname === '/' ? 'index.html' : pathname);
  if (pathname === '/assistant' || pathname === '/assistant/') {
    filePath = path.join(__dirname, 'assistant.html');
  } else if (pathname === '/train' || pathname === '/train/' || pathname === '/app' || pathname === '/app/') {
    filePath = path.join(__dirname, 'train.html');
  } else if (pathname === '/blog' || pathname === '/blog/') {
    filePath = path.join(__dirname, 'blog', 'index.html');
  } else if (pathname.startsWith('/blog/') && !path.extname(pathname)) {
    const slugFile = path.join(__dirname, `${pathname.replace(/\/+$/, '')}.html`);
    if (fs.existsSync(slugFile)) {
      filePath = slugFile;
    } else {
      filePath = path.join(__dirname, '404.html');
    }
  } else if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    const htmlCandidate = path.join(__dirname, `${pathname.replace(/\/+$/, '')}.html`);
    if (fs.existsSync(htmlCandidate)) {
      filePath = htmlCandidate;
    } else {
      filePath = path.join(__dirname, '404.html');
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const statusCode = path.basename(filePath) === '404.html' ? 404 : 200;

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end('Server error loading file');
      return;
    }
    res.writeHead(statusCode, { 'Content-Type': contentType });
    res.end(content);
  });
});

let currentPort = Number(PORT);

function listen(port) {
  server.listen(port, () => {
    console.log(`\nPECK Fitness running:`);
    console.log(`  Landing page:       http://localhost:${port}/`);
    console.log(`  PECK Train App:     http://localhost:${port}/train`);
    console.log(`  SEO/AEO Blog Hub:   http://localhost:${port}/blog`);
    console.log(`  AI Assistant page:  http://localhost:${port}/assistant`);
    console.log(`  Sitemap / Robots:   http://localhost:${port}/sitemap.xml | /robots.txt | /llms.txt\n`);
  });
}

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    currentPort += 1;
    console.warn(`Port in use. Trying port ${currentPort}...`);
    setTimeout(() => listen(currentPort), 250);
  } else {
    console.error('Server error:', err);
  }
});

listen(currentPort);
