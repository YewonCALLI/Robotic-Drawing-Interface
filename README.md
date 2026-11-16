# Bottle Pattern Studio

패드(또는 휴대폰)의 패턴 에디터에서 **Apply to bottle**을 누르면, Rhino 8 / Grasshopper가 그 패턴을 받아 평면과 실제 병의 앞면 180°에 바로 그려 줍니다. 서버는 Grasshopper 컴포넌트가 Rhino 안에서 직접 켜므로, Rhino 컴퓨터에서 터미널을 열 필요가 없습니다.

## 준비 (한 번)

1. **에디터 묶음 만들기** (Node.js가 있는 아무 컴퓨터에서): `npm install` 후 `npm run package`. `dist/bottle-pattern-studio.zip`이 생깁니다. 안에는 빌드된 에디터(`out/`), `bridge.py`, `grasshopper_receiver.py`가 들어 있어 Rhino 컴퓨터에는 Node.js가 필요 없습니다.
2. Rhino 컴퓨터에서 ZIP을 풀고, 병 모델의 Grasshopper 정의(.gh)를 **그 폴더 안에 저장**합니다. 다른 곳에 두려면 아래 `project` 입력에 폴더 경로를 넣습니다.
3. 캔버스에 **Python 3 Script** 컴포넌트를 추가하고 `grasshopper_receiver.py` 내용을 붙여 넣습니다. 입력은 **Item access**로 설정합니다.

| 입력 | 타입 힌트 | 연결 |
|---|---|---|
| `bottle` | Brep | 기존 `Bottle Lines`의 `surface`에 들어가는 `barefoot_body` Brep를 같은 자리에서 분기 |
| `front` | float | 각도 슬라이더. 월드 +X를 앞면으로 쓰면 0°, +Y를 앞면으로 쓰면 90° |
| `marker` | str | 로봇이 지금 그릴 마커. **Value List**(이름 White…Black, 값 0…7)를 연결 |
| `bake` | bool | **Button**. 누르면 마커별 Rhino 레이어(`Bottle Pattern::Gold` 등)에 구움 |
| `project` | str (선택) | `bridge.py`가 있는 폴더. 비우면 .gh 파일이 있는 폴더 |
| `port` | int (선택) | 기본 8765 |

| 출력 | 의미 |
|---|---|
| `out` | 서버 상태, 받은 버전, 사용한 마커, 표면에 닿지 않은 샘플 수 |
| `flat` | 100×100 평면의 확인용 획. 마커별 가지 `{0}` White … `{7}` Black |
| `mapped` | 병 바디에 매핑된 획. 가지 번호는 `flat`과 같음 |
| `selected` | `marker`로 고른 마커의 `mapped` 획만. **로봇 경로에 연결하는 출력** |
| `markers` | 이번 패턴이 쓰는 마커와 획 개수 |
| `code` | 연결 코드 |
| `editor` | 이 컴퓨터에서 열 에디터 주소 (`http://127.0.0.1:8765/`) |
| `tablet` | 패드가 접속할 주소 |

마커 번호: 0 White · 1 Gold · 2 Silver · 3 Bronze · 4 Red · 5 Blue · 6 Green · 7 Black. 순서를 바꾸려면 `lib/pattern.ts`와 `bridge.py`의 `MARKERS`, `grasshopper_receiver.py`의 `MARKER_COLORS`를 함께 바꿉니다.

처음 실행할 때 macOS가 Rhino의 들어오는 연결을 허용할지 물으면 **허용**합니다. 그래야 패드가 접속할 수 있습니다.

## 쓰는 방법

1. Rhino에서 .gh 정의를 엽니다. 컴포넌트가 서버를 켜고 `out`에 "Bridge running"이 표시됩니다.
2. 같은 컴퓨터의 브라우저에서 `editor` 주소(`http://127.0.0.1:8765/`)를 엽니다. 연결 코드가 자동으로 채워지고, **Tablet QR**을 누르면 패드용 QR이 나옵니다.
3. 같은 신뢰할 수 있는 네트워크의 패드 카메라로 QR을 찍습니다. 코드가 채워진 에디터가 열리고, 패드는 코드를 기억합니다.
4. 패드에서 그리고 **Apply to bottle**을 누르면 컴포넌트가 자동으로 다시 계산되어 병에 패턴이 나타납니다. 버튼을 누를 필요가 없습니다.
5. 에디터에서 타일 위의 색 동그라미로 마커를 고르고 그립니다. 8개를 다 쓸 필요는 없고, 획이 있는 마커만 전송됩니다.
6. **마커별로 로봇 그리기**: `marker` Value List에서 첫 마커(예: Gold)를 고르면 `selected`에 그 마커의 획만 나옵니다. 로봇이 다 그리면 실제 마커를 바꾸고 Value List를 다음 마커로 바꿔 다시 실행합니다. `markers` 출력에 이번 패턴이 쓰는 마커 목록이 나옵니다.
7. 필요하면 `bake`를 눌러 마커별 Rhino 레이어로 구워 둡니다. 다시 누르면 그 레이어의 내용을 새 패턴으로 바꿉니다.

- 연결 코드는 `.pairing-code` 파일(git 제외)에 저장되어 Rhino를 다시 켜도 같습니다. 바꾸려면 이 파일을 지우고 Rhino를 다시 켭니다.
- 코드와 QR은 Rhino 컴퓨터 자신(127.0.0.1)에서만 보입니다.
- 서버는 Rhino를 끄면 같이 꺼지고, 최신 패턴 한 개를 메모리에 보관합니다.
- 학교 Wi-Fi에서 기기 간 연결이 막혀 있다면, 먼저 Rhino 컴퓨터 자체의 브라우저에서 테스트합니다.
- `bridge.py`나 `grasshopper_receiver.py`를 고친 뒤에는 Rhino를 다시 켜야 새 코드가 적용됩니다.

### Rhino 없이 테스트

`python3 bridge.py --bind 0.0.0.0`로 서버만 따로 켤 수도 있습니다(`--new-code`로 코드 교체, `--host 192.168.x.x`로 패드용 IP 지정). 이때 Rhino 컴포넌트와 같은 포트를 쓰면 충돌하니 둘 중 하나만 켭니다.

## 매핑과 범위

가로 좌표를 앞면을 중심으로 ±90°에 대응시킵니다. 세로 좌표는 병 바디 높이의 34%를 차지하며, 그 영역의 중심은 바디 높이의 44% 위치로 고정되어 있습니다(`lib/pattern.ts`의 `CENTER`). 패턴은 가로 3회, 세로 2회 반복해 보냅니다(`COLUMNS`, `ROWS`). 바디는 월드 Z 방향으로 서 있고, XY 바운딩박스 중심을 통과하는 수직축을 기준으로 사용합니다. 각 2D 샘플에서 실제 Brep와 방사 방향 선의 교점을 구합니다. 병 바디를 중심축 주위로 보고 각 높이와 방향에서 바깥 표면 교점을 택하는 방식입니다.

이 컴포넌트는 기존 Bottle Lines와 병렬로 연결하는 미리보기용입니다. 기존 Move / RAPID 입력에는 연결하지 않습니다. 웹/API는 로컬에서 검사했으며, Rhino 안에서 서버를 켜고 자동으로 다시 계산하는 부분과 실제 병 매핑은 Rhino 8에서 확인해야 합니다.

## 에디터 개발

Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS 4. `npm run build`는 정적 사이트(`out/`)를 만들고 `bridge.py`가 이를 서빙합니다.

개발 중에는 터미널 두 개에서 `python3 bridge.py`와 `npm run dev`를 함께 실행하고 `http://127.0.0.1:3000/`을 엽니다. 개발 서버는 `/api/*` 요청을 `http://127.0.0.1:8765`의 브리지로 넘깁니다(`BRIDGE_URL`로 변경 가능). 개발 서버는 이 컴퓨터에서만 열리므로, 패드로 테스트할 때는 빌드한 뒤 브리지 주소를 씁니다.

- `app/globals.css`: 디자인 토큰(색, 글꼴, 브레이크포인트)
- `components/Studio.tsx`: 상태와 동작, 화면 구성
- `components/DrawCanvas.tsx`, `RepeatPreview.tsx`: 그리기 캔버스와 반복 미리보기
- `components/Header.tsx`, `Button.tsx`, `SectionHead.tsx`: UI
- `components/Tutorial.tsx`: 첫 방문 튜토리얼(Guide 버튼으로 다시 열기, 본 기록은 브라우저 localStorage `itar2026.tutorialSeen`)
- `hooks/useCanvas.ts`: 고해상도 캔버스 크기 추적
- `lib/pattern.ts`: 타일 반복, 이음새 단계, Rhino 전송용 좌표 변환, 고정값(`COLUMNS`, `ROWS`, `CENTER`)
- `public/fonts/`: Pretendard, af Another Sans
