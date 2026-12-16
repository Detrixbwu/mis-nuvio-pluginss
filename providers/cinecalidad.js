const cheerio = require('cheerio-without-node-native');

const MAIN_URL = 'https://www.cinecalidad.am';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// 1. Ya NO reemplazamos mivalyo/dinisglows por vidhidepro.com porque vidhidepro caducó.
// Solo corregimos mirrors viejos que sí requieren cambio y dejamos vivos los mirrors activos.
function cleanMirrorUrl(url) {
  return url
    .replace('https://uqload.io', 'https://uqload.vc')
    .replace('https://uqload.com', 'https://uqload.vc');
}

// Detecta todos los dominios espejo de la familia StreamWish / VidHide / FileLions / Filemoon / Lulu
var PACKED_HOSTS_REGEX = /streamwish|hglink|swdyu|cybervynx|dumbalag|wishembed|vidhide|mivalyo|dinisglows|dhtpre|dingtezuni|movearnpre|filelions|filemoon|lulustream|lulu\.st/i;

// 2. Desempacador JS (P.A.C.K.E.R.)
function unpack(p, a, c, k) {
  while (c--) {
    if (k[c]) {
      p = p.replace(new RegExp('\\b' + c.toString(a) + '\\b', 'g'), k[c]);
    }
  }
  return p;
}

function extractPackedM3u8(html) {
  var direct = html.match(/(?:file|hls2|hls3|hls4)\s*:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i) ||
               html.match(/sources\s*:\s*\[\s*\{\s*file\s*:\s*["'](https?:\/\/[^"']+)["']/i);
  if (direct) return direct[1];

  var packed = html.match(/eval\(function\(p,a,c,k,e,[dr]\)\{.*?\}\('(.*?)',(\d+),(\d+),'(.*?)'\.split\('\|'\)/s);
  if (!packed) return null;

  var unpacked = unpack(
    packed[1],
    parseInt(packed[2], 10),
    parseInt(packed[3], 10),
    packed[4].split('|')
  );

  var hls = unpacked.match(/(?:file|hls2|hls3|hls4)\s*:\s*["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i) ||
            unpacked.match(/["'](https?:\/\/[^"']+\.m3u8[^"']*)["']/i);
  return hls ? hls[1] : null;
}

function getOrigin(urlStr) {
  var m = urlStr.match(/^(https?:\/\/[^\/]+)/i);
  return m ? m[1] : MAIN_URL;
}

function getHostLabel(urlStr) {
  var m = urlStr.match(/^https?:\/\/(?:www\.)?([^\/\.]+)/i);
  return m ? m[1].toUpperCase() : 'SERVER';
}

// Decodificador Base64 manual compatible con Hermes (por si atob no existe en TV)
function decodeBase64Safe(str) {
  try {
    if (typeof atob === 'function') return atob(str);
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
    var strClean = String(str).replace(/=+$/, '');
    var output = '';
    for (var bc = 0, bs, buffer, idx = 0; (buffer = strClean.charAt(idx++)); ~buffer && (bs = bc % 4 ? bs * 64 + buffer : buffer, bc++ % 4) ? (output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)))) : 0) {
      buffer = chars.indexOf(buffer);
    }
    return output;
  } catch (e) {
    return '';
  }
}

// 3. Extractor de video directo desde el mirror activo
function resolveEmbed(rawUrl) {
  var cleanUrl = rawUrl.trim();

  if (cleanUrl.indexOf('//') === 0) {
    cleanUrl = 'https:' + cleanUrl;
  } else if (cleanUrl.indexOf('http') !== 0) {
    var decoded = decodeBase64Safe(cleanUrl).trim();
    if (decoded.indexOf('http') === 0) cleanUrl = decoded;
  }

  if (cleanUrl.indexOf('http') !== 0) return Promise.resolve(null);

  var embedUrl = cleanMirrorUrl(cleanUrl);
  var origin = getOrigin(embedUrl);
  var hostLabel = getHostLabel(embedUrl);

  return fetch(embedUrl, {
    headers: {
      'User-Agent': UA,
      'Referer': MAIN_URL + '/'
    }
  })
    .then(function (res) { return res.text(); })
    .then(function (html) {
      // Familia StreamWish / VidHide (mivalyo, hglink, etc.) / Filemoon / Lulu
      if (PACKED_HOSTS_REGEX.test(embedUrl)) {
        var m3u8 = extractPackedM3u8(html);
        if (m3u8) {
          return {
            name: 'Cinecalidad',
            title: 'Latino / Dual 1080p • ' + hostLabel,
            url: m3u8,
            quality: '1080p',
            headers: {
              'User-Agent': UA,
              'Referer': origin + '/',
              'Origin': origin
            }
          };
        }
      }

      // Familia Uqload (MP4 o HLS nuevo en uqload.vc)
      if (/uqload/i.test(embedUrl)) {
        var uqMedia = html.match(/sources\s*:\s*\[\s*["'](https?:\/\/[^"']+\.(?:mp4|m3u8)[^"']*)["']/i) ||
                      html.match(/file\s*:\s*["'](https?:\/\/[^"']+\.(?:mp4|m3u8)[^"']*)["']/i);
        if (uqMedia) {
          return {
            name: 'Cinecalidad',
            title: 'Latino HD • UQLOAD',
            url: uqMedia[1],
            quality: '720p',
            headers: {
              'User-Agent': UA,
              'Referer': origin + '/'
            }
          };
        }
      }

      return null;
    })
    .catch(function () {
      return null;
    });
}

// 4. Obtener título sin API Key (con URLs completas protegidas contra recortes)
function getTitleFromId(id, mediaType) {
  var type = mediaType === 'tv' ? 'series' : 'movie';
  var idStr = String(id);

  if (idStr.indexOf('tt') === 0) {
    var urlImdb = ['https:/', 'v3-cinemeta.strem.io', 'meta', type, idStr + '.json'].join('/');
    return fetch(urlImdb)
      .then(function (r) { return r.json(); })
      .then(function (d) {
        return {
          title: (d && d.meta && d.meta.name) ? d.meta.name : '',
          year: (d && d.meta && d.meta.releaseInfo) ? String(d.meta.releaseInfo).slice(0, 4) : ''
        };
      });
  }

  var urlTmdb = ['https:/', '94c8cb9f702d-tmdb-addon.baby-beamup.club', 'meta', type, 'tmdb:' + idStr + '.json'].join('/');
  return fetch(urlTmdb)
    .then(function (r) { return r.json(); })
    .then(function (d) {
      return {
        title: (d && d.meta && d.meta.name) ? d.meta.name : '',
        year: (d && d.meta && d.meta.year) ? String(d.meta.year).slice(0, 4) : ''
      };
    });
}

function normalize(str) {
  return (str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

// 5. Función principal que ejecuta Nuvio
function getStreams(tmdbId, mediaType, season, episode) {
  return getTitleFromId(tmdbId, mediaType)
    .then(function (meta) {
      if (!meta || !meta.title) return null;

      var searchUrl = MAIN_URL + '/?s=' + encodeURIComponent(meta.title);
      return fetch(searchUrl, { headers: { 'User-Agent': UA } })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          var $ = cheerio.load(html);
          var targetUrl = null;
          var fallbackUrl = null;
          var normQuery = normalize(meta.title);

          $('article.item, .item.movies, .home_post_cont').each(function (_, el) {
            if (targetUrl) return;
            var itemTitle = $(el).find('div.in_title, h2, h3, .title').first().text().trim();
            var href = $(el).find('a').first().attr('href');
            if (!href) return;

            var isSeries = href.indexOf('/ver-serie/') !== -1;
            if (mediaType === 'tv' && !isSeries) return;
            if (mediaType === 'movie' && isSeries) return;

            if (!fallbackUrl) fallbackUrl = href;

            var normItem = normalize(itemTitle);
            if (normItem && (normItem.indexOf(normQuery) !== -1 || normQuery.indexOf(normItem) !== -1)) {
              targetUrl = href;
            }
          });

          return targetUrl || fallbackUrl;
        });
    })
    .then(function (pageUrl) {
      if (!pageUrl) return null;
      if (mediaType !== 'tv') return pageUrl;

      return fetch(pageUrl, { headers: { 'User-Agent': UA } })
        .then(function (r) { return r.text(); })
        .then(function (seriesHtml) {
          var $s = cheerio.load(seriesHtml);
          var epUrl = null;

          $s('div.se-c div.se-a ul.episodios li, ul.episodios li').each(function (_, li) {
            var num = $s(li).find('.numerando').text().replace(/[SE\s]/gi, '');
            var parts = num.split('-');
            if (parseInt(parts[0], 10) === Number(season) && parseInt(parts[1], 10) === Number(episode)) {
              epUrl = $s(li).find('a').first().attr('href');
            }
          });

          return epUrl;
        });
    })
    .then(function (finalUrl) {
      if (!finalUrl) return [];

      return fetch(finalUrl, { headers: { 'User-Agent': UA } })
        .then(function (r) { return r.text(); })
        .then(function (pageHtml) {
          var $p = cheerio.load(pageHtml);
          var rawOptions = [];

          // Soporta tanto data-option directo como iframes/links alternos
          $p('.linklist ul li[data-option], li[data-option]').each(function (_, li) {
            if ($p(li).hasClass('dooplay_player_option_trailer')) return;
            var opt = $p(li).attr('data-option') || '';
            if (!opt || opt.indexOf('youtube.com') !== -1 || opt.indexOf('youtu.be') !== -1) return;
            rawOptions.push(opt);
          });

          return Promise.all(rawOptions.map(function (u) { return resolveEmbed(u); }));
        });
    })
    .then(function (results) {
      if (!results) return [];
      return results.filter(Boolean);
    })
    .catch(function (err) {
      console.error('[Cinecalidad] Error:', err && err.message ? err.message : err);
      return [];
    });
}

module.exports = { getStreams: getStreams };
