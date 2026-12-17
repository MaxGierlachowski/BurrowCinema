# Third-party notices

The Apple TV app plays with AetherEngine (second player, `app/modules/apple-player`), which brings the parts below. The app
shows them with their notices and full license texts under Einstellungen › Open-Source-Lizenzen
(`app/src/app/licenses.tsx`, data in `app/src/lib/openSourceLicenses.json`).

| Part | Version | License | Source |
| --- | --- | --- | --- |
| AetherEngine | 7.83.1 | LGPL-3.0 with App Store / DRM exception (GPL-3.0 text included, LGPL-3.0 section 4) | https://github.com/superuser404notfound/AetherEngine/tree/7.83.1 |
| FFmpeg (libavcodec, libavformat, libavutil, libswresample, libswscale, libavfilter) | n9.1, FFmpegBuild 4.1.4 | LGPL-2.1-or-later | https://github.com/superuser404notfound/FFmpegBuild/tree/4.1.4 |
| dav1d | 1.5.5 | BSD-2-Clause | FFmpegBuild 4.1.4 |
| zimg | 3.0.6 | WTFPL | FFmpegBuild 4.1.4 |
| libzvbi | 0.2.46 | LGPL-2.0-or-later (conveyed under LGPL-2.1), `ure.c` MIT | FFmpegBuild 4.1.4 |
| libdovi (dovi_tool `dolby_vision` crate) | LibDovi 2.2.0 | MIT (dual MIT OR Apache-2.0, used as MIT), Copyright (c) quietvoid and contributors | https://github.com/quietvoid/dovi_tool |
| Anime4K | | MIT, Copyright (c) 2019-2021 bloc97 | https://github.com/bloc97/Anime4K |

- The FFmpeg frameworks stay dynamic in `BurrowCinema.app/Frameworks/` (`app/plugins/withPlayerEngine.js`), so they can be replaced by an own build (LGPL relinking).
- AetherEngine is linked statically; its App Store exception covers that. It is used unmodified.
- FFmpegBuild, LibDovi and the versions above are what AetherEngine 7.83.1 resolved on 2026-12-17. After an engine update, take the texts and versions again from the packages (AetherEngine `docs/licensing.md`, FFmpegBuild `LICENSES/`, LibDovi `LICENSE`).
