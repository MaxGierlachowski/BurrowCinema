// Generates the demo mode's artwork, clips, trickplay sheets and subtitles into public/demo/ (GitHub Pages).
// Run from the repo root: node .github/scripts/make-demo-media.mjs  (needs Playwright's Chromium and ffmpeg).
// Existing files are kept; delete public/demo/ to make everything again.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { DEMO_CLIP_SECONDS, demoMovies, demoSeries } from '../../shared/demoCatalog.ts'

// Playwright through require, so a globally installed copy is found too.
const { chromium } = createRequire(import.meta.url)('playwright')
const OUT = 'public/demo'
for (const dir of ['img', 'video', 'subs']) mkdirSync(`${OUT}/${dir}`, { recursive: true })

function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** An SVG landscape: sky in the title's hue, sun or moon, stars at night and the motif in front. */
function scene({ hue, motif, night }, w, h, seed) {
  const r = random(seed)
  const light = night ? 12 : 55
  const sky = `<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="hsl(${hue + 20} 60% ${light - 6}%)"/><stop offset="0.65" stop-color="hsl(${hue} 70% ${light + 18}%)"/>
    <stop offset="1" stop-color="hsl(${hue - 15} 80% ${light + 30}%)"/></linearGradient>`
  const parts = [`<rect width="${w}" height="${h}" fill="url(#sky)"/>`]
  if (night) for (let i = 0; i < 90; i++) parts.push(`<circle cx="${r() * w}" cy="${r() * h * 0.6}" r="${r() * 1.6 + 0.3}" fill="white" opacity="${r() * 0.8 + 0.2}"/>`)
  const sun = { x: w * (0.2 + r() * 0.6), y: h * (0.25 + r() * 0.2), r: Math.min(w, h) * (night ? 0.07 : 0.12) }
  parts.push(`<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r * 2.2}" fill="hsl(${hue + 30} 100% 80%)" opacity="0.15"/>`)
  parts.push(`<circle cx="${sun.x}" cy="${sun.y}" r="${sun.r}" fill="${night ? '#f4f1e6' : `hsl(${hue + 35} 100% 88%)`}"/>`)

  const layer = (i, n) => `hsl(${hue + 10} ${night ? 35 : 45}% ${(night ? 22 : 42) - (i / n) * (night ? 18 : 34)}%)`
  const ridge = (base, rough, color, step) => {
    let d = `M0 ${h}`
    for (let x = 0; x <= w + step; x += step) d += ` L${x} ${base - r() * rough}`
    return `<path d="${d} L${w} ${h} Z" fill="${color}"/>`
  }
  if (motif === 'mountains') for (let i = 0; i < 4; i++) parts.push(ridge(h * (0.55 + i * 0.12), h * 0.22, layer(i, 4), w / (6 + i * 3)))
  if (motif === 'forest') {
    for (let i = 0; i < 3; i++) {
      parts.push(ridge(h * (0.62 + i * 0.12), h * 0.06, layer(i, 3), w / 8))
      for (let t = 0; t < 14 + i * 6; t++) {
        const x = r() * w, base = h * (0.66 + i * 0.12), th = h * (0.1 + r() * 0.12 + i * 0.04), tw = th * 0.35
        parts.push(`<path d="M${x} ${base - th} L${x + tw} ${base} L${x - tw} ${base} Z" fill="${layer(i, 3)}"/>`)
      }
    }
  }
  if (motif === 'sea') {
    const horizon = h * 0.62
    parts.push(`<rect y="${horizon}" width="${w}" height="${h - horizon}" fill="hsl(${hue + 10} 55% ${night ? 10 : 30}%)"/>`)
    for (let i = 0; i < 18; i++) {
      const y = horizon + (i + 1) * ((h - horizon) / 19), len = sun.r * (2.4 - i * 0.08) * (0.6 + r() * 0.6)
      parts.push(`<rect x="${sun.x - len / 2}" y="${y}" width="${len}" height="${2 + i * 0.25}" fill="hsl(${hue + 35} 100% 85%)" opacity="${0.55 - i * 0.025}"/>`)
    }
    const lx = w * (sun.x > w / 2 ? 0.18 : 0.78)
    parts.push(ridge(horizon + h * 0.02, h * 0.02, layer(2, 3), w / 10).replace(`M0 ${h}`, `M0 ${horizon + h * 0.04}`))
    parts.push(`<rect x="${lx - w * 0.015}" y="${horizon - h * 0.18}" width="${w * 0.03}" height="${h * 0.18}" fill="${layer(3, 3)}"/>`)
    parts.push(`<circle cx="${lx}" cy="${horizon - h * 0.19}" r="${w * 0.012}" fill="#fff7d0"/>`)
  }
  if (motif === 'city') {
    parts.push(ridge(h * 0.8, 0, layer(2, 3), w))
    for (let x = 0; x < w;) {
      const bw = w * (0.04 + r() * 0.06), bh = h * (0.15 + r() * 0.4)
      parts.push(`<rect x="${x}" y="${h * 0.8 - bh}" width="${bw}" height="${bh + h * 0.2}" fill="${layer(r() * 2 + 1, 3)}"/>`)
      for (let wy = h * 0.8 - bh + 8; wy < h * 0.78; wy += 14) {
        for (let wx = x + 5; wx < x + bw - 6; wx += 10) if (r() < 0.3) parts.push(`<rect x="${wx}" y="${wy}" width="4" height="6" fill="#ffd98a" opacity="0.85"/>`)
      }
      x += bw + 2
    }
  }
  if (motif === 'desert') {
    for (let i = 0; i < 3; i++) {
      const base = h * (0.62 + i * 0.13)
      parts.push(`<path d="M0 ${base} Q${w * (0.2 + r() * 0.3)} ${base - h * 0.12} ${w * 0.6} ${base} T${w} ${base - h * 0.05} L${w} ${h} L0 ${h} Z" fill="${layer(i, 3)}"/>`)
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${sky}</defs>${parts.join('')}</svg>`
}

const page = await (await chromium.launch()).newPage()

async function shoot(file, w, h, body, transparent = false) {
  if (existsSync(file)) return
  await page.setViewportSize({ width: w, height: h })
  await page.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;overflow:hidden;font-family:'Inter Display',Inter,sans-serif;background:transparent">${body}</body></html>`)
  await page.screenshot({ path: file, omitBackground: transparent, ...(file.endsWith('.jpg') ? { type: 'jpeg', quality: 82 } : {}) })
}

const shade = 'position:absolute;inset:0;background:linear-gradient(transparent 45%,rgba(0,0,0,.85))'
const poster = (t) => `<div style="position:relative;width:600px;height:900px">${scene(t.art, 600, 900, t.year * 7 + t.art.hue)}
  <div style="${shade}"></div>
  <div style="position:absolute;top:36px;left:0;right:0;text-align:center;color:#fff;opacity:.85;font-size:22px;letter-spacing:1px">${t.tagline}</div>
  <div style="position:absolute;bottom:60px;left:30px;right:30px;text-align:center;color:#fff">
    <div style="font-size:${t.name.length > 14 ? 54 : 74}px;font-weight:800;line-height:1.05;text-shadow:0 4px 20px rgba(0,0,0,.6)">${t.name}</div>
    <div style="margin-top:18px;font-size:20px;opacity:.75;letter-spacing:3px;text-transform:uppercase">${t.cast.join(' · ')}</div>
  </div></div>`
const logo = (t) => `<div style="width:800px;height:240px;display:flex;align-items:center;justify-content:center;color:#fff;
  font-size:${t.name.length > 14 ? 76 : 104}px;font-weight:800;text-shadow:0 4px 18px rgba(0,0,0,.55)">${t.name}</div>`

const playable = []
for (const t of [...demoMovies, ...demoSeries]) {
  await shoot(`${OUT}/img/${t.id}-Primary.jpg`, 600, 900, poster(t))
  await shoot(`${OUT}/img/${t.id}-Backdrop.jpg`, 1280, 720, scene(t.art, 1280, 720, t.year * 7 + t.art.hue))
  await shoot(`${OUT}/img/${t.id}-Logo.png`, 800, 240, logo(t), true)
  if (!('seasons' in t)) playable.push({ id: t.id, label: t.name })
}
for (const s of demoSeries) {
  for (const [si, episodes] of s.seasons.entries()) {
    await shoot(`${OUT}/img/${s.id}-s${si + 1}-Primary.jpg`, 600, 900, poster({ ...s, tagline: `Staffel ${si + 1}`, art: { ...s.art, hue: s.art.hue + si * 25 } }))
    for (const [ei, name] of episodes.entries()) {
      const id = `${s.id}-s${si + 1}e${ei + 1}`
      await shoot(`${OUT}/img/${id}-Primary.jpg`, 960, 540, scene({ ...s.art, hue: s.art.hue + si * 25 }, 960, 540, si * 100 + ei + 3))
      playable.push({ id, label: `${s.name} · S${si + 1}E${ei + 1} ${name}` })
    }
  }
}
await page.context().browser().close()

// A slow camera move over the backdrop or still, a quiet chord and the title, with a trickplay sheet for the seek bar.
const ff = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const fps = 25, frames = DEMO_CLIP_SECONDS * fps
const chord = [220, 277.18, 329.63].map((f) => `sin(2*PI*${f}*t)`).join('+')
for (const { id, label } of playable) {
  const image = existsSync(`${OUT}/img/${id}-Backdrop.jpg`) ? `${OUT}/img/${id}-Backdrop.jpg` : `${OUT}/img/${id}-Primary.jpg`
  const video = `${OUT}/video/${id}.mp4`
  if (!existsSync(video)) {
    const text = label.replace(/[:']/g, ' ')
    ff('-loop', '1', '-i', image, '-f', 'lavfi', '-i', `aevalsrc=0.05*(${chord})*(0.6+0.4*sin(2*PI*0.1*t)):s=44100:d=${DEMO_CLIP_SECONDS}`,
      '-filter_complex', `[0]scale=1920:1080,zoompan=z='1+0.15*on/${frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=960x540:fps=${fps},` +
        `drawtext=fontfile=/usr/share/fonts/opentype/inter/Inter-SemiBold.otf:text='Burrow Cinema Demo  ·  ${text}':x=24:y=h-44:fontsize=20:fontcolor=white@0.8,format=yuv420p[v]`,
      '-map', '[v]', '-map', '1', '-t', String(DEMO_CLIP_SECONDS), '-c:v', 'libx264', '-profile:v', 'main', '-crf', '30', '-preset', 'slow', '-g', '50',
      '-c:a', 'aac', '-b:a', '64k', '-ac', '2', '-af', `afade=t=in:d=2,afade=t=out:st=${DEMO_CLIP_SECONDS - 3}:d=3`, '-movflags', '+faststart', video)
  }
  const sheet = `${OUT}/Videos/${id}/Trickplay/320/0.jpg`
  if (!existsSync(sheet)) {
    mkdirSync(`${OUT}/Videos/${id}/Trickplay/320`, { recursive: true })
    ff('-i', video, '-vf', 'fps=1/10,scale=320:180,tile=10x1', '-frames:v', '1', '-q:v', '6', sheet)
  }
}

writeFileSync(`${OUT}/subs/de.vtt`, `WEBVTT

00:00:02.000 --> 00:00:07.000
Willkommen im Demo Modus von Burrow Cinema.

00:00:09.000 --> 00:00:15.000
Alles hier ist ausgedacht: Filme, Serien und Bilder.

00:00:20.000 --> 00:00:26.000
Mit dem eigenen Jellyfin Server siehst du hier deine Mediathek.
`)
