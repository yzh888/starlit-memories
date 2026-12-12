# Starlit Memories · 星光回忆树

A 3D particle Christmas tree that holds your photos. Open your hand to scatter it into a spiral galaxy, close it to gather the tree back, and export the whole thing as a video with your own music. It is one static page, and your photos never leave your browser.

<p align="center">
  <a href="https://yzh888.github.io/starlit-memories/"><img alt="Play it now in your browser" src="https://img.shields.io/badge/%E2%96%B6%20Play%20now%20%C2%B7%20%E7%AB%8B%E5%8D%B3%E4%BD%93%E9%AA%8C-yzh888.github.io%2Fstarlit--memories-ffd56b?style=for-the-badge&labelColor=0b0d18"></a>
</p>

<p align="center">
  <a href="https://yzh888.github.io/starlit-memories/">Tree</a> ·
  <a href="https://yzh888.github.io/starlit-memories/?mode=galaxy">Galaxy</a> ·
  <a href="https://yzh888.github.io/starlit-memories/?theme=frost">Frost theme</a> ·
  <a href="https://yzh888.github.io/starlit-memories/?mode=galaxy&theme=blossom">Blossom galaxy</a> ·
  <a href="#中文说明">中文说明</a>
</p>

No install, no sign-up. Open the link on a computer or phone and it runs.

| Open hand → galaxy, fist → tree | Pinch → pull one photo up close |
| :---: | :---: |
| ![Switching between tree and galaxy with hand gestures](docs/hands.gif) | ![Pinching to bring a single photo forward](docs/photo-grab.gif) |

*Filmed on a real setup with a webcam; the camera inset is top-left.* ▶ [Full clip (MP4, 28 s)](docs/hands.mp4)

<details>
<summary>Exported video straight from the page (no camera)</summary>

![Tree to galaxy and back](docs/demo.gif)

▶ [Full exported video with sound (MP4, 38 s)](docs/demo.mp4)

</details>

| The tree | Galaxy mode | A photo up close |
| --- | --- | --- |
| ![The particle tree with photos](docs/tree.jpg) | ![Galaxy mode](docs/galaxy.jpg) | ![Focused photo](docs/photo.jpg) |

## Features

- **Particle tree ↔ galaxy.** Up to 16,000 GPU-animated particles morph between a tiered tree with spiral garlands and a three-armed rotating galaxy. The star on top becomes the galaxy's core.
- **Your photos as polaroids.** Upload or drag in any number of photos. They keep their original proportions, get a date caption, hang on the tree and drift through the galaxy. Click one to bring it up close.
- **Hand gestures** (optional, webcam):
  - ✊ Fist: gather into the tree
  - 🖐 Open hand: scatter into a galaxy
  - ↔ Move your palm: orbit the camera
  - 🤏 Pinch: grab the photo nearest your hand; release to put it back
- **Music that drives the light.** A built-in music-box *Jingle Bells* is synthesised live with Web Audio, so no audio file is shipped. You can also play your own MP3. Bloom and particle size pulse with the bass.
- **Export a video.** Records the 3D scene, your title and the music to MP4 (or WebM, depending on the browser), up to 60 seconds. With the camera on, the video corner can show your hand skeleton (default, face-free), the camera view, or nothing.
- **Make it yours.** Click the title or subtitle to edit them. Three colour themes (Classic, Frost, Blossom), Chinese/English UI, and it works on phones.
- **Private by design.** Photos are stored in your browser's IndexedDB. There is no server and no upload. Hand tracking runs locally with MediaPipe.

## Use it

Open the [live demo](https://yzh888.github.io/starlit-memories/) and:

1. Click **Upload photos**, or drop images onto the page.
2. Click the title to write your own message.
3. Press **Play** for music, then **Start recording** to export a video.

Keyboard: `Space` switches tree / galaxy, `H` hides the UI, `F` toggles fullscreen, `Esc` puts a photo back.

Link parameters let you share a specific look:

| Parameter | Effect |
| --- | --- |
| `?mode=galaxy` | Open in galaxy mode |
| `?theme=frost` | `classic`, `frost` or `blossom` |
| `?clean` | Hide the UI, which is good for screenshots |

Example: `https://yzh888.github.io/starlit-memories/?mode=galaxy&theme=blossom`

## Run locally

No build step. Any static server works:

```bash
git clone https://github.com/yzh888/starlit-memories.git
cd starlit-memories
python -m http.server 8000
# open http://localhost:8000
```

The camera needs `localhost` or HTTPS. Everything is served from the site itself (no CDN), so it also works in mainland China: Three.js in `vendor/three`, MediaPipe Tasks Vision and its WebAssembly in `vendor/mediapipe`, the hand model in `models/`, fonts in `fonts/`.

## Deploy your own copy

Fork the repo, then go to **Settings → Pages → Deploy from a branch → `main` / root**. Your copy will be live at `https://<you>.github.io/starlit-memories/`.

## How it works

| File | What it does |
| --- | --- |
| `js/app.js` | Scene, particle shader, photos, interaction, recording |
| `js/hands.js` | MediaPipe Hand Landmarker → fist / open / pinch + palm position |
| `js/music.js` | Web Audio music box, analyser for the beat, stream for the recorder |
| `js/store.js` | IndexedDB persistence for photos |
| `js/i18n.js` | Chinese / English strings |

- Each particle stores both a tree position and a galaxy position. A single uniform `uMix` blends them in the vertex shader with a per-particle delay and a swirl, so the transition costs nothing on the CPU.
- Photos render in a second pass after bloom, so white polaroid frames don't glow.
- Video export draws the WebGL canvas and the title onto an offscreen 2D canvas every frame, then combines `captureStream()` with the Web Audio output in a `MediaRecorder`.

## Browser support

Recent Chrome, Edge, Safari and Firefox on desktop and mobile. Hand gestures need a webcam, and work best in Chrome or Edge. MP4 export needs Chrome 126+ or Safari. Other browsers save WebM.

## License

[MIT](LICENSE). *Jingle Bells* (James Lord Pierpont, 1857) is in the public domain, and the arrangement here is synthesised in code. Sample cards are drawn procedurally, so the repo contains no third-party images or audio. Bundled: [Three.js](https://threejs.org) (MIT), [MediaPipe](https://github.com/google-ai-edge/mediapipe) Tasks Vision and Hand Landmarker model (Apache-2.0), Cormorant Garamond and Great Vibes fonts (SIL OFL).

---

## 中文说明

一棵会装下你照片的 3D 粒子圣诞树。张开手，它散成一片旋转的星河；握拳，又聚回成树。可以换上你自己的音乐，一键导出视频。整个项目就是一个静态网页，**照片只存在你自己的浏览器里，不会上传到任何地方**。

**▶ [点这里直接玩 → yzh888.github.io/starlit-memories](https://yzh888.github.io/starlit-memories/)**（不用安装、不用注册，电脑和手机都能打开）

### 能做什么

- **粒子树 ↔ 星河：** 最多 1.6 万个粒子由 GPU 驱动，在“分层圣诞树 + 螺旋彩带”和“三旋臂星河”之间来回变换，树顶的星星会变成星河的核心。
- **照片做成拍立得：** 上传或直接拖进来，不限张数。照片保持原比例，自动配上日期，挂在树上、飘在星河里，点一下就能放大。
- **手势控制**（可选，需要摄像头）：
  - ✊ 握拳：聚成圣诞树
  - 🖐 张开手：散成星河
  - ↔ 移动手掌：旋转视角
  - 🤏 捏合：抓起离手最近的照片，松开放回
- **音乐带动光效：** 内置一段八音盒版《Jingle Bells》，由 Web Audio 实时合成，不带任何音频文件。也可以换成你自己的 MP3。光晕和粒子会跟着低音一起跳动。
- **导出视频：** 把 3D 画面、标题和音乐一起录成 MP4 或 WebM（取决于浏览器），最长 60 秒。开着摄像头录的时候，视频左上角可以显示手势骨架（默认，不露脸）、摄像头画面，或者什么都不显示。
- **改成你的样子：** 点标题、副标题就能直接改字。有三套配色（经典金绿、冰雪蓝、樱花粉），中英文界面，手机也能用。

### 怎么用

1. 点 **上传照片**，或者把图片拖进页面。
2. 点标题，写上你想说的话。
3. 点 **播放** 放音乐，再点 **开始录制** 导出视频。

快捷键：空格切换树和星河，`H` 隐藏界面，`F` 全屏，`Esc` 放回照片。

链接参数：`?mode=galaxy` 直接打开星河，`?theme=blossom` 指定配色，`?clean` 隐藏界面。

### 部署自己的一份

Fork 这个仓库，然后进入 **Settings → Pages**，选 `main` 分支的根目录。几分钟后就能在 `https://你的用户名.github.io/starlit-memories/` 打开。

觉得好玩的话，欢迎点个 ⭐。
