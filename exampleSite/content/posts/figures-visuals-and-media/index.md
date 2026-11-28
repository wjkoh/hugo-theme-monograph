---
title: "Figures, Wide Charts, Image Grids, Audio, and Video Media"
summary: "Demonstrating standard figures, wide breakout vector charts with borders, side-by-side 2-up raster comparisons, and native HTML5 audio and video containers."
date: 2026-11-28T10:00:00-08:00
tags: [media, figures, svg, visuals]
toc: true
---

Visual storytelling needs predictable sizing rules. Standard inline figures belong inside the 66-character reading column, while dense charts and multi-panel comparisons benefit from breaking out to the full 940-pixel desktop frame.

## Standard Content-Width Figure

Appending `#border` to an image URL adds a subtle hairline frame and soft elevation shadow while keeping the figure aligned with body text.

![Standard architectural schematic aligned with the prose column](diagram-standard.svg#border "Figure 1: Standard content-width vector schematic with #border framing.")

## Wide Breakout Vector Chart

Appending `#wide-border` promotes the figure into the CSS Grid breakout track on desktop and scales proportionally down to mobile width with zero cropping.

![Wide latency comparison chart spanning the breakout track](chart-wide.svg#wide-border "Figure 2: Wide breakout vector chart using #wide-border for high-density visual inspection.")

## Side-by-Side Comparison Grid

Wrapping two figures in `<div class="figure-grid">` aligns them evenly across the desktop breakout width and stacks them cleanly into a single vertical column below 640 pixels.

<div class="figure-grid">
  <figure class="is-bordered">
    <img src="photo-landscape.png" alt="Synthetic editorial landscape study in warm tones" loading="lazy" decoding="async">
    <figcaption>Figure 3a: Warm daylight palette calibration card (1200 x 800 PNG).</figcaption>
  </figure>
  <figure class="is-bordered">
    <img src="photo-detail.png" alt="Synthetic editorial geometric grid study in cool tones" loading="lazy" decoding="async">
    <figcaption>Figure 3b: Cool nocturnal contrast calibration card (1200 x 800 PNG).</figcaption>
  </figure>
</div>

## Native HTML5 Audio, Synced Subtitles, and Video

Monograph provides a zero-dependency `audio` shortcode for both plain audio playback and spoken-word clips paired with WebVTT subtitles. Because browsers do not render `<track>` cues visually on `<audio>` elements, Monograph syncs a live subtitle bar, a toggleable `CC` control, and a click-to-seek timestamped transcript that expands automatically when printed to US Letter paper.

### Plain Audio Playback

{{< audio src="sample-clip.wav" title="Harmonic Chime (Plain Audio)" caption="Audio Sample 1: Synthesized two-second harmonic chime (PCM WAV, 44.1 kHz) verifying standard HTML5 audio playback." >}}

### Audio With Synchronized WebVTT Subtitles

{{< audio src="sample-narration.mp3" captions="sample-narration.vtt" lang="en" label="English" title="Editorial Narration (Synced WebVTT Subtitles)" caption="Audio Sample 2: Spoken English excerpt (18.5 s MP3, 64 kbps) paired with millisecond-aligned WebVTT cues, live caption display, and a clickable transcript." >}}

### Native HTML5 Video

<figure class="media-frame">
  <video controls playsinline preload="metadata" poster="photo-landscape.png" src="sample-motion.mp4">
    Your browser does not support HTML5 video.
  </video>
  <figcaption>Video Sample 1: Two-second minimalist geometric motion test (H.264 MP4) verifying responsive 16:9 aspect framing.</figcaption>
</figure>
