/**
 * schema-normalizer.js
 * Thin adapter: parse JSON from Ollama, delegate population to FormAutoPopulateService.
 */
(function () {
  'use strict';

  function parse(raw) {
    if (typeof raw === 'object' && raw !== null) return raw;

    let text = String(raw).trim();
    if (text.startsWith('```')) {
      const lines = text.split('\n');
      if (lines[lines.length - 1].trim() === '```') lines.pop();
      lines.shift();
      text = lines.join('\n').trim();
    }

    try {
      return JSON.parse(text);
    } catch (e) {
      console.error('[SchemaUtils] JSON parse failed:', e.message);
      return null;
    }
  }

  function populate(data, options) {
    if (!data) {
      console.warn('[SchemaUtils] populate() called with null/undefined data');
      return null;
    }

    if (window.FormAutoPopulateService?.populate) {
      return window.FormAutoPopulateService.populate(data, options);
    }

    console.error('[SchemaUtils] FormAutoPopulateService not loaded');
    return null;
  }

  window.SchemaUtils = { parse, populate };
})();

