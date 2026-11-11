# 카구야의 빼빼로 — 에셋 제작 목록

게임 페이지(`/kaguyas_pepero`)에서 지금 레터박스(X 표시 점선 박스)로 비어 있는 자리를 채울 이미지 목록입니다.
게임 화면 이미지(1~9번) 경로는 `src/js/pages/kaguyasPeperoPage.js` 맨 위의 `ASSETS` 표에, 스토리·엔딩 장면과 인물 표정 그림(12~18번)은 각 **대사 파일**(`src/data/forEvent/kaguyasPepero/*.json`)의 `scenes`, `characters` 에 넣으면 됩니다(형식: `docs/kaguyas-pepero-dialogue.md`).
값이 `null` 이거나 이미지를 불러오지 못하면 그 자리는 계속 레터박스로 보입니다. 그래서 하나씩 채워 가도 됩니다.
**반죽과 막대(10, 11번)는 제작하지 않습니다.** `ASSETS` 값을 `null` 로 두면 게임이 기본 막대를 직접 그리며, 레터박스로 보이지 않습니다.
**플레이 화면의 물체(3~8번)는 완성되어 연결돼 있습니다.** 기준 크기의 3배로 그린 도트 그림이고, 파일은 `src/data/forEvent/kaguyasPepero/Img/` 에 있습니다. 다른 그림으로 바꾸려면 같은 이름으로 덮어쓰거나 `ASSETS` 경로를 바꾸면 됩니다.

---

## 1. 한눈에 보는 목록 (제작 16종, 10·11번 제외)

화면은 **672 × 378(16:9) 기준 좌표**로 짜여 있고, 이 화면 전체를 창 크기에 맞춰 늘리거나 줄입니다.
아래 "기준 크기"는 그 기준 화면에서 차지하는 크기입니다.

| # | 이름(`ASSETS` / 대사 파일) | 쓰는 곳 | 기준 크기 (px) | 비율 | 배경 투명 | 맞춤 방식 | 권장 파일명 |
|---|---|---|---|---|---|---|---|
| 1 | `배경` | 메인 메뉴, 스토리 다시보기, 결과창 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `background.png` |
| 2 | `로고` | 메인 메뉴 위쪽 (**완성**) | 260 × 83 | 25:8 | O | 비율 유지 | `Kaguya_pepero_LOGO.png` |
| 3 | `반죽 기계` | 플레이 왼쪽 위 (**완성**) | 128 × 152 | 약 6:7 | O | 비율 유지 | `dough_machine.png` |
| 4 | `오븐` | 플레이 위쪽 가운데(벽에 붙음) (**완성**) | 224 × 144 | 약 14:9 | O | 비율 유지 | `oven.png` |
| 5 | `오븐 칸` | 오븐 안의 칸 3개(같은 그림 3번) (**완성**) | 56 × 96 | 7:12 | O | 비율 유지 | `oven_slot.png` |
| 6 | `초콜릿 통` | 플레이 가운데 오른쪽(바닥에 놓임) (**완성**) | 108 × 128 | 약 5:6 | O | 비율 유지 | `choco_pot.png` |
| 7 | `쟁반` | 플레이 오른쪽 아래(완성품이 위로 쌓임) (**완성**) | 104 × 28 | 약 4:1 | O | 비율 유지 | `tray.png` |
| 8 | `작업대` | 반죽 기계 아래부터 오븐 아래까지 이어지는 긴 탁자(반죽이 위로 쌓임) (**완성**) | 400 × 28 | 약 14:1 | O | 비율 유지 | `workbench.png` |
| 9 | `카구야` | 구운 막대를 들고 있는 동안 오른쪽에서 나오는 얼굴 | 70 × 70 | 1:1 | O | 비율 유지 | `kaguya_face.png` |
| 10 | `반죽` | 아직 굽지 않은 막대 (**제작 안 함, 게임 기본 막대 사용**) | 7 × 84 | 1:12 | - | - | - |
| 11 | `막대` | 구운 막대(초콜릿 전). 작업대·쟁반에서는 눕혀서 씀 (**제작 안 함, 게임 기본 막대 사용**) | 7 × 84 | 1:12 | - | - | - |
| 12 | `intro.json` 의 `scenes` | 인트로 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `scene_story.png` |
| 13 | `hidden/hidden2.json` 의 `scenes` | 히든 엔딩 2: 쟁반 15개 이상 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `ending_hidden2.png` |
| 14 | `hidden/hidden1.json` 의 `scenes` | 히든 엔딩 1: 쟁반 0개, 11개 이상 먹음 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `ending_hidden1.png` |
| 15 | `endings/perfect.json` 의 `scenes` | 엔딩: 쟁반 10개 이상 전부 완벽 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `ending_perfect.png` |
| 16 | `endings/success.json` 의 `scenes` | 엔딩: 12,000점 이상 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `ending_success.png` |
| 17 | `endings/fail.json` 의 `scenes` | 엔딩: 12,000점 미만 | 672 × 378 | 16:9 | X | 꽉 채움(잘림) | `ending_fail.png` |
| 18 | 대사 파일의 `characters.<인물>.expressions` | 스토리·엔딩 화면의 인물 표정 그림(표정마다 한 장) | 270 × 236 | 약 7:6 | O | 비율 유지(아래 맞춤) | `kaguya_smile.png` 등 |

- **비율 유지**: 비율이 다르면 남는 부분이 비어 보입니다(잘리지는 않음). 비율을 최대한 맞춰 주세요.
- **꽉 채움(잘림)**: 비율이 다르면 가장자리가 잘립니다.
- 플레이 화면 위쪽에는 반죽 기계와 오븐이, **바닥선(화면 y 366)** 에는 작업대·초콜릿 통·쟁반이 있고, 그 사이는 막대를 흔들며 옮기는 빈 공간입니다.

---

## 2. 해상도와 내보내기 규칙

- 게임은 이미지를 `image-rendering: pixelated`(도트가 뭉개지지 않는 확대)로 그립니다.
- **최종 파일은 기준 크기의 정수배**로 내보내 주세요. 1배(진짜 도트 크기) 또는 2배·3배를 권장하고, 한 게임 안에서는 **배수를 하나로 통일**해야 도트 굵기가 섞이지 않습니다.
  - 예: 2배로 통일하면 배경 1344 × 756, 반죽 기계 256 × 304 …
- **지금 쓰는 배수는 3배입니다.** 3~8번 물체가 3배(예: 반죽 기계 384 × 456)로 그려져 있으니, 남은 게임 화면 그림(카구야 얼굴 210 × 210 등)도 3배로 맞추면 도트 굵기가 섞이지 않습니다.
- 생성형 AI는 보통 1024 × 1024 같은 크기로 뽑아 주므로, **해당 비율로 뽑은 뒤 → 비율에 맞게 자르고 → "최근접 이웃(Nearest Neighbor)" 방식으로 축소**하세요. 일반(쌍선형) 축소를 쓰면 도트가 흐려집니다.
- 투명 배경이 필요한 것(표의 "O")은 PNG 알파로 저장하세요. AI가 투명 배경을 못 만들면 단색 배경으로 뽑은 뒤 배경 제거를 하면 됩니다.
- 글자는 이미지에 넣지 마세요(로고 제외). 버튼·이름표·점수는 게임이 직접 그립니다.
- 상표 문제를 피하려고 "빼빼로" 상품 로고나 포장 디자인은 넣지 않는 것이 좋습니다. 프롬프트에서도 `chocolate-dipped biscuit stick`처럼 일반 명칭을 씁니다.

---

## 3. 공통 프롬프트

모든 에셋 프롬프트 앞에 **공통 스타일**을, 뒤에 **공통 제외어**를 붙이면 그림체가 맞춰집니다.
(영어 프롬프트가 대부분의 이미지 생성기에서 더 잘 먹힙니다.)

### 색감 기준: 밝은 낮의 집 부엌

게임 전체를 아트보드 "REAL WORLD" 33쪽(이사한 타워 맨션 거실, 이로하의 책상)의 색감에 맞춥니다. 그림체는 지금처럼 도트이고, 참고하는 것은 **색과 빛**뿐입니다.

| 역할 | 이름 | 참고 이미지에서 뽑은 색 | 게임에 쓰는 색 |
|---|---|---|---|
| 벽, 패널 바탕 | warm white | `#afb2af` | `#f3efe6` |
| 수납장, 바닥 등 나무 가구 | honey oak (노란빛 도는 나무) | `#775f49` | `#d9b566` |
| 테두리 | walnut brown | `#6d5646` | `#5a4632` |
| 주요 버튼, 포인트 벽 | rose pink (참고 이미지의 초록 대신 게임에서 정한 색) | - | `#c24d78` |
| 쟁반 테두리 등 작은 포인트 | salmon pink | `#c78774` | `#e0917a` |
| 금속, 상판 | slate gray | `#6b777d` | `#8a9499` |
| 창으로 드는 햇빛 | sunlight cream | `#eaceaf` | `#ffe9c9` |

참고 이미지에서 뽑은 색은 그림자까지 섞인 평균값이라, 더 밝은 톤을 원하는 방향에 맞춰 올렸습니다. 게임 화면의 색은 `src/css/pages/kaguyas-pepero-page.css` 맨 위에 있습니다.

**공통 스타일 (앞에 붙이기)**

```
pixel art, 16-bit retro game asset, crisp hard pixel edges, no anti-aliasing, limited color palette, flat cel shading with 2-3 tones, dark walnut brown outline, bright modern home kitchen theme, soft natural daylight, light and airy mood, wooden furniture in a warm yellowish honey oak tone, palette: warm white #f3efe6, honey oak #d9b566, walnut brown #5a4632, rose pink #c24d78, salmon pink #e0917a, slate gray #8a9499, sunlight cream #ffe9c9, chocolate brown #5b3020,
```

**공통 제외어 (네거티브 프롬프트 칸, 없으면 맨 뒤에 "no …"로)**

```
photorealistic, 3d render, smooth gradient, blur, anti-aliasing, painterly, dark moody lighting, night scene, neon colors, text, letters, watermark, signature, brand logo, frame, border, UI elements, extra objects, cropped subject
```

**투명 배경이 필요한 에셋에 추가**

```
isolated single object, centered, plain solid background, full object visible, game sprite
```

**카구야가 나오는 그림에 추가** — 외형은 직접 채워 주세요(이 문서에서는 정하지 않았습니다)

```
Kaguya, [머리색], [머리 모양], [눈 색], [옷차림], [특징 소품]
```

> 카구야가 나오는 그림(9, 12~17번)은 생김새가 매번 달라지기 쉽습니다. 마음에 드는 카구야 그림 한 장을 기준으로 정해 두고, 이미지 참조(img2img, 캐릭터 레퍼런스) 기능으로 이어서 뽑는 것을 권장합니다.

---

## 4. 에셋별 상세와 프롬프트

각 항목의 "게임이 위에 그리는 것"은 이미지 위에 코드가 겹쳐 그리는 요소입니다. 그 자리는 복잡하게 그리지 말고 비워 두세요.
좌표는 **그 이미지의 왼쪽 위를 (0, 0)으로 한 기준 크기 px**입니다.

### 1) 배경 — 672 × 378, 불투명

- 메인 메뉴, 스토리 다시보기, 결과창 뒤에 깔립니다. 플레이 화면에는 쓰지 않습니다.
- 게임이 위에 그리는 것:
  - 메인 메뉴 전체에 흐르는 빼빼로 무늬(불투명도 28%, 몇 개는 한 바퀴씩 돎, 메인 메뉴에서만)
  - 메뉴 로고 (206, 57) 크기 260 × 83
  - 메뉴 버튼 (231, 168) ~ (441, 310)
  - 스토리 다시보기 패널 (176, 44) ~ (496, 334)
  - 메뉴 아래쪽 양 구석의 작은 글자(왼쪽 저작권, 오른쪽 음악 출처)
  - 결과창 패널 (196, 76) ~ (476, 302)
- 가운데는 차분하게, 볼거리는 가장자리에 두세요.
- 창 비율이 16:9가 아니면 창을 꽉 채우도록 위아래나 양옆이 조금 잘립니다. 잘려도 되는 내용만 가장자리에 두세요.

```
[공통 스타일] wide 16:9 background, bright modern apartment kitchen interior in the daytime, yellowish honey oak wood cabinets and furniture, white walls, one rose pink accent wall, salmon pink bar stools, sunlight streaming through a large window onto a wooden floor, shelves with jars of chocolate and biscuit sticks, calm empty center area for menu, decorative details only near edges, no characters [공통 제외어]
```

### 2) 로고 — 260 × 83, 투명

**완성: 제작하지 않아도 됩니다.** `src/data/forEvent/kaguyasPepero/Img/Kaguya_pepero_LOGO.png` (427 × 127, 투명)를 씁니다.

- 메뉴에서 게임이 위아래로 움직이고 양옆으로 기울이는 동작을 계속 반복합니다.
- 도트 그림이 아니므로 다른 에셋과 달리 부드럽게 확대합니다.

### 3) 반죽 기계 — 128 × 152, 투명

- 화면 (12, 38) 에 놓입니다. 위쪽 깔때기의 반죽 공이 잘리지 않도록 처음보다 위로 2px(그림 6px) 늘렸습니다. 클릭하면 **아래 가운데(그림 기준 x 64, 아래 끝)** 에서 반죽이 나와 바로 밑 작업대로 떨어집니다. 그 자리에 반죽 나오는 입구를 그려 주세요.
- 오른쪽 바깥(화면 x 157)에 반죽 게이지(6칸)가 붙습니다. 게임을 시작하면 2초 동안 "만드는 중"이라 게이지가 아래에서부터 차오르고 그림이 살짝 어두워집니다.
- **장식 없이 단순하게** 그립니다. 노란 몸통에 깔때기, 빨간 버튼 하나, 작은 램프 하나, 아래 노즐이 전부입니다.
- 반죽을 다 쓰면 저절로 차지 않고 "채우기!"가 깜빡이며 그림 테두리가 살구색으로 빛납니다. 이때 기계를 누르면 다시 2초 동안 만듭니다.
- 기계 바로 아래 작업대 더미에는 반죽이 최대 6개까지 쌓이고, 가득 차면 더 뽑히지 않습니다.
- 누르면 게임이 그림 전체를 살짝 눌렀다 펴는 움직임을, 만드는 중에 누르면 좌우로 흔드는 움직임을 줍니다.

```
[공통 스타일] [투명 배경 추가] simple dough extruding machine, plain yellow rounded metal body, stainless steel hopper on top filled with dough, one big round red press button on front, one small indicator lamp, dough nozzle at the bottom center with a little dough squeezing out, no decorations, slightly taller than wide [공통 제외어]
```

### 4) 오븐 — 224 × 144, 투명

- 화면 (196, 36) 에 벽에 붙은 모양으로 놓입니다. 안쪽 칸 3개는 `오븐 칸` 그림이 따로 겹쳐집니다.
- 게임이 위에 그리는 것:
  - 칸 3개: (16, 24), (84, 24), (152, 24) 각 56 × 96
  - 굽기 게이지 3개: 같은 x 위치, y 128, 각 56 × 4. 그 칸에서 굽는 동안에만 보입니다(모자람 빨강, 적당함 초록, 넘침 어두운 초록).
  - 칸 위로 피어오르는 김·연기(오븐 위 빈 공간으로 올라감)
- 칸 자리는 어둡고 단순하게, 게이지 자리(y 128 ~ 132)는 무늬 없이 비워 두세요. 위쪽 0 ~ 24 에는 손잡이와 조작부가 있습니다.
- **평범한 스테인리스 빌트인 오븐**으로 그립니다. 가로 손잡이, 오른쪽 위 조작부, 넓은 어두운 창이 전부이고, 칸 3개는 그 창 안에 놓입니다. 칸 안에 막대는 그리지 마세요.

```
[공통 스타일] [투명 배경 추가] plain built-in kitchen oven, front view, brushed stainless steel body, straight horizontal bar handle along the top, small dark control panel at the top right, one wide dark glass window divided into three tall empty compartments, plain flat strip below the window, no decorations, wider than tall, 14:9 aspect ratio [공통 제외어]
```

### 5) 오븐 칸 — 56 × 96, 투명

- 오븐 칸 하나의 안쪽입니다. 같은 그림이 3번 쓰입니다.
- 게임이 위에 그리는 것: 막대 한 개(굵기 7)가 칸 가운데 (24, 6) 위치에 세워집니다. 막대가 잘 보이도록 가운데는 어둡게 해 주세요.
- 굽는 동안 게임이 칸 아래쪽에 주황색 불빛을 덧씌우고, 타기 시작하면 빨갛게 깜빡입니다.
- 그림에는 불꽃 없이 **어두운 벽, 선반 하나, 아래 열선 하나**만 그립니다. 켜졌는지는 게임이 덧씌우는 불빛으로 구분합니다.

```
[공통 스타일] [투명 배경 추가] single tall oven compartment interior, dark gray inner wall, one thin wire rack near the bottom, one plain unlit heating element at the very bottom, no flames, empty middle, 7:12 aspect ratio [공통 제외어]
```

### 6) 초콜릿 통 — 108 × 128, 투명

- 화면 (432, 238) 에 바닥선에 붙여 놓입니다.
- **그림의 맨 윗변이 초콜릿 수면입니다.** 막대가 수면 아래로 들어간 비율로 깊이를 판정하므로, 초콜릿 윗면을 그림 맨 위에 꽉 붙여 주세요.
- 완벽 깊이가 70% 언저리라 막대(길이 84)가 수면 아래로 60px 가까이 들어갑니다. 통 안쪽이 깊어 보이게 그려 주세요.
- 통 위쪽(그림 바깥)은 막대를 흔들며 담그는 "깊이 조절 구간"이고, 막대를 담근 동안 오른쪽에 깊이 게이지가 나타납니다.
- 막대는 통 **앞**에 겹쳐 그려지고, 막대가 수면에 닿으면 윗변에서 초콜릿 방울이 튑니다.
- **간단한 스테인리스 냄비**로 그립니다. 몸통, 입구 테두리, 양쪽 손잡이와 맨 위 초콜릿 수면만 있고 버너와 장식은 없습니다.

```
[공통 스타일] [투명 배경 추가] simple deep stainless steel pot of melted chocolate, viewed from the front standing on the floor, flat chocolate surface flush with the very top edge of the image, plain metal rim, two small side handles, no decorations, slightly taller than wide, 5:6 aspect ratio [공통 제외어]
```

### 7) 쟁반 — 104 × 28, 투명

- 화면 (560, 338) 에 바닥선에 붙여 놓이는 납작한 스테인리스 쟁반과, 그 아래를 채우는 대리석 받침입니다. 완성된 막대는 **원래 크기 그대로 눕혀서 위로 쌓입니다**(막대 길이 84, 20개면 약 160px 높이).
- 게임이 위에 그리는 것: 막대 더미가 접시 윗변 바로 위, 가로 가운데(그림 기준 x 52)를 중심으로 쌓입니다.
- 그래서 **접시 윗면이 그림 윗변에 맞닿게** 그려 주세요.
- 쟁반 위쪽 공간(그림 바깥)은 막대 더미와 카구야 얼굴 자리입니다.

```
[공통 스타일] [투명 배경 추가] flat plain stainless steel tray seen from the front, resting on a simple white marble block, flat top surface at the top edge, no decorations, very wide 4:1 aspect ratio, empty tray [공통 제외어]
```

### 8) 작업대 — 400 × 28, 투명

- 반죽 기계 아래부터 오븐 아래까지, 화면 (12, 338) 에 바닥선에 붙여 놓이는 **긴 대리석 탁자** 입니다.
- 반죽 기계에서 나온 반죽이 이 위로 떨어져 **눕혀진 채 위로 쌓이고**, 다른 막대도 이 위 **아무 자리에나** 내려놓을 수 있습니다(겹치면 그 위에 얹힘).
- 게임이 위에 그리는 것: 막대 더미가 탁자 윗변 바로 위에 쌓입니다(가운데 x 는 그림 기준 44 ~ 356 사이). 그래서 **윗판 윗면이 그림 윗변에 맞닿게** 그려 주세요.
- 갓 초콜릿을 묻힌 막대를 올려 두면 윗면에 초콜릿 방울 자국이 떨어집니다.

```
[공통 스타일] [투명 배경 추가] long white marble kitchen counter seen from the front, soft gray veins, polished slab on top of a plain marble front, flat top surface at the very top edge, no drawers, very wide 14:1 aspect ratio, empty [공통 제외어]
```

### 9) 카구야 — 70 × 70, 투명

- 평소에는 화면 오른쪽 밖에 숨어 있다가, **먹을 수 있는 막대(구운 뒤)를 쟁반 쪽으로 가져오면 오른쪽에서 스윽 나옵니다.**
  - 나오는 자리: 화면 (596, 16) ~ (666, 86), 쟁반 더미의 오른쪽 위
  - 막대를 얼굴 위에 놓으면 먹고, 얼굴이 아닌 쟁반에 놓으면 쌓입니다.
- 게임이 위에 그리는 것:
  - 막대를 얼굴 위에 올리면 살구색 테두리가 생기고 살짝 커집니다.
  - 먹을 때 막대가 입(그림 기준 (35, 46) 근처)으로 빨려 들어가며, 부스러기가 튀고 얼굴이 오물거립니다.
- 오른쪽 가장자리에서 고개를 내민 느낌이 나도록 **얼굴은 왼쪽(화면 안쪽)을 보게**, 입을 벌리고 기다리는 표정을 권장합니다.

```
[공통 스타일] [투명 배경 추가] [카구야 외형 추가] chibi face peeking in from the right side, head and a bit of shoulder, facing left, big eyes, mouth wide open eagerly waiting to eat a snack, readable at small size, square 1:1 [공통 제외어]
```

### 10) 반죽, 11) 막대 — 제작 안 함

게임이 그리는 기본 막대를 그대로 씁니다. `ASSETS` 의 `'반죽'`, `'막대'` 는 `null` 로 둡니다.

- 7 × 84 크기의 막대에 1px 테두리를 두른 모양입니다.
- 색은 굽는 정도에 따라 게임이 정하고, 그 위에 명암과 결만 담긴 투명 그림 `stick_shade.png` 를 얹습니다(CSS `.stick-body`).
- 초콜릿은 담근 깊이만큼 아래쪽에 갈색(`#5b3020`)으로 덧칠되고, 광택은 `choco_shade.png` 입니다(CSS `.stick-choco`).

### 12) 인트로 장면 — 672 × 378, 불투명

- 게임 시작 전 인트로 화면의 배경입니다. 대사 파일 `intro.json` 의 `scenes` 에 장면 이름 → 이미지 경로로 넣습니다. 장면은 여러 장 둘 수 있고, 대사 줄마다 `"scene": "장면 이름"` 으로 바꿉니다.
- 지금 대사는 `[임시]` 문구입니다. 줄거리가 정해지면 같은 파일의 `lines` 를 채우면 됩니다.
- 게임이 위에 그리는 것:
  - 아래쪽 대사 칸 (16, 282) ~ (656, 364) 과 그 왼쪽 위 화자 이름표
  - 인물 표정 그림(18번): 왼쪽 (16, 56) / 가운데 (201, 56) / 오른쪽 (386, 56), 각 270 × 236 (아래 10px 는 대사 칸 뒤)
  - 왼쪽 위 제목표, 오른쪽 위 "건너뛰기" 버튼
- 인물 그림이 앞에 서므로, 배경은 인물 없이 그리는 편이 자연스럽습니다.
- 창 비율이 16:9가 아니면 창을 꽉 채우도록 위아래나 양옆이 조금 잘립니다.

```
[공통 스타일] 16:9 visual novel background illustration, [장면 내용], no characters, plain lower quarter for dialogue box [공통 제외어]
```

### 13 ~ 17) 엔딩 장면 5종 — 각 672 × 378, 불투명

- 레이아웃 규칙은 인트로 장면과 같습니다. 각 엔딩의 대사 파일(`endings/*.json`, `hidden/*.json`) 의 `scenes` 에 넣습니다.
- 줄거리는 아직 정해지지 않았으므로 `[장면 내용]`은 직접 채워 주세요. 아래 "분위기"는 엔딩 달성 조건에서 떠올린 참고용입니다.

| 대사 파일 | 달성 조건 | 분위기 참고 |
|---|---|---|
| `hidden/hidden2.json` | 쟁반 15개 이상 | 엄청나게 많이 만들었다 |
| `hidden/hidden1.json` | 쟁반 0개, 먹은 개수 11개 이상 | 만든 걸 카구야가 전부 먹어 버렸다 |
| `endings/perfect.json` | 쟁반 10개 이상, 전부 완벽 | 흠잡을 데 없는 완성품 |
| `endings/success.json` | 총점 12,000 이상 | 무난한 성공 |
| `endings/fail.json` | 총점 12,000 미만 | 아쉬운 결과 |

```
[공통 스타일] [카구야 외형 추가] 16:9 visual novel style ending illustration, [장면 내용], [분위기], characters and focus in the upper three quarters, plain lower quarter for dialogue box [공통 제외어]
```

### 18) 인물 표정 그림 — 270 × 236, 투명

- 스토리·엔딩 화면에 서는 인물 그림입니다. **표정마다 한 장**씩, 대사 파일의 `characters.<인물>.expressions` 에 `"표정 이름": "이미지 경로"` 로 넣습니다(지금은 `기본`, `웃음`, `놀람`, `시무룩` 자리가 있고 더 늘려도 됩니다).
- 그림은 자리 칸(270 × 236) 안에서 **아래에 맞춰** 비율 유지로 그려집니다. 가슴께에서 잘린 상반신(가로 약 1.2:1, 예: `Img/Character/Kaguya/`)에 맞춘 크기이고, 잘린 아랫단은 대사 칸 뒤로 들어갑니다.
- 말하는 인물은 살짝 올라오고, 말하지 않는 인물은 어둡게 처리됩니다.
- 대사 칸(화면 y 282 아래)에 칸 아래 10px 가 가려지므로 그림 맨 아래에 중요한 것을 두지 마세요.
- 표정끼리는 **크기·위치·윤곽을 맞춰야** 표정이 바뀔 때 몸이 튀지 않습니다. 기준 표정 한 장을 정하고 이미지 참조로 이어서 뽑기를 권장합니다.

```
[공통 스타일] [투명 배경 추가] [카구야 외형 추가] visual novel character sprite, chest-up, facing viewer, [표정: smiling / surprised / sulking …], same pose and framing as the reference, 6:5 aspect ratio [공통 제외어]
```

---

## 5. 게임에 연결하는 방법

### 파일 두는 곳: `src/data/forEvent/kaguyasPepero/Img/` (음악은 `Music/`)

- `src/assets/`는 git에 올라가지 않습니다(gitignore). 그래서 Workers Builds 배포본에는 포함되지 않습니다.
- 다른 페이지는 `cdnConfig.js`로 `../assets/...` 경로를 R2 주소로 바꿔 읽지만, 이 게임 페이지는 그 파일을 읽지 않습니다.
- `src/data/forEvent/kaguyasPepero/`는 git에 올라가고 `src/` 그대로 사이트에 배포되므로, 대사 JSON과 같은 폴더에서 이미지·음악을 함께 관리합니다.

```
src/data/forEvent/kaguyasPepero/Img/Kaguya_pepero_LOGO.png
src/data/forEvent/kaguyasPepero/Img/dough_machine.png
...
```

### `ASSETS` 표 채우기

`src/js/pages/kaguyasPeperoPage.js` 위쪽의 `ASSETS` 에서 `null`을 경로로 바꿉니다. 경로는 HTML 문서 기준 상대 경로입니다.

```js
var ASSETS = {
  '배경': '../data/forEvent/kaguyasPepero/Img/background.png',
  '로고': '../data/forEvent/kaguyasPepero/Img/Kaguya_pepero_LOGO.png',
  '반죽 기계': '../data/forEvent/kaguyasPepero/Img/dough_machine.png',
  // 아직 없는 것은 null 그대로 두면 레터박스로 보입니다.
  '카구야': null,
  ...
  // 반죽·막대는 제작하지 않으므로 null 로 둡니다(게임 기본 막대 사용).
  '반죽': null,
  '막대': null
};
```

### R2에 올리고 싶다면

- 이미지가 무겁다면 R2에 올리고 **전체 주소**(`https://pub-…r2.dev/assets/image/kaguyasPepero/…`)를 `ASSETS`에 넣어도 됩니다.
- 이 경우 업로드는 기존처럼 `src/assets/image/` 에 두고 `sync_to_r2.py` 로 올립니다.

### 확인

- 이미지가 `src/` 안에 있으므로 `cd src && python -m http.server` 로 바로 띄워도 보입니다.
- 경로가 틀리면 오류 없이 레터박스로 돌아가므로, 이미지가 안 보이면 경로부터 확인하세요.

---

## 6. 체크리스트

- [ ] 카구야 외형 기준 그림 1장 정하기 (9, 12~17번 공통 레퍼런스)
- [x] 배율 정하기: 3배
- [ ] 1 배경
- [x] 2 로고
- [x] 3 반죽 기계
- [x] 4 오븐
- [x] 5 오븐 칸
- [x] 6 초콜릿 통 (윗변 = 수면)
- [x] 7 쟁반
- [x] 8 작업대
- [ ] 9 카구야 얼굴
- [x] 10 반죽 막대 — 제작 안 함 (게임 기본 막대 사용)
- [x] 11 구운 막대 — 제작 안 함 (게임 기본 막대 사용)
- [ ] 12 인트로 장면 + `intro.json` 대사
- [ ] 13 히든 엔딩 2 장면 + `hidden/hidden2.json` 대사
- [ ] 14 히든 엔딩 1 장면 + `hidden/hidden1.json` 대사
- [ ] 15 완벽 엔딩 장면 + `endings/perfect.json` 대사
- [ ] 16 성공 엔딩 장면 + `endings/success.json` 대사
- [ ] 17 실패 엔딩 장면 + `endings/fail.json` 대사
- [ ] 18 카구야 표정 그림(기본·웃음·놀람·시무룩 …)
