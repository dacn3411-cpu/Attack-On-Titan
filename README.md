# Attack on Titan: Omni-Directional Mobility (ODM) VMI Training

MediaPipe HandLandmarker 기반 양손 실시간 트래킹과 Three.js 1인칭 3D 입체기동장치를 결합한 **눈-손 협응(Eye-Hand Coordination) 및 시각운동통합(VMI) 훈련 웹 게임**입니다.

- **바로 플레이 (GitHub Pages)**: https://dacn3411-cpu.github.io/aot-odm-vmi-training/

---

## 주요 보완 및 구현 사항

1. **ES Modules 모듈화 아키텍처**: 단일 파일 비대화 문제를 해결하기 위해 물리·월드·거인·VMI·트래킹·입력·오디오를 독립 모듈로 분리했습니다.
2. **공식 `@mediapipe/tasks-vision` (`HandLandmarker`) 적용**: 유지보수가 종료된 레거시 `@mediapipe/hands` 대신 공식 Tasks Vision API를 사용하며, 60fps 3D 렌더링과 추론 루프를 분리했습니다. 또한 화면 X좌표 기반 좌/우 손 판별로 미러링 반전 오인식을 방지했습니다.
3. **궤도 보정(Orbit Assist) + AABB 벽면 슬라이딩**: 거인 몸체에 와이어를 걸었을 때 목덜미 뒤편으로 자연스럽게 선회할 수 있도록 궤도 보조력을 추가했고, `InstancedMesh` 건물과 별도 AABB 배열로 벽면 충돌/슬라이딩을 처리합니다.
4. **PC / 태블릿 백업 조작 일관성 확보**: 웹캠이 없는 환경에서도 좌클릭(왼손·파랑) / 우클릭(오른손·주황) / Space(양손 부스터·빨강) 및 태블릿 전용 대형 터치 패드로 1:1 색상-손 매핑 훈련이 그대로 동작합니다.
5. **100점 만점 VMI 평가 수식 명문화**:
   - **조준 정확도 (30점)**: 명중률 × 30 − 오입력 감점(회당 2점, 최대 −10점)
   - **2단계 반응속도 (20점)**: 시각-조준 도달 RT(400ms 이하 12점 ~ 1800ms 이상 0점) + 운동-실행 RT(220ms 이하 8점 ~ 1000ms 이상 0점)
   - **좌우 손 협응 (20점)**: 왼손/오른손 성공률 균형도(10점) + 1.5초 이내 좌우 교대 성공률(10점)
   - **목표물 추적 (15점)**: 이동 표적 추적 유지 프레임 비율 × 15
   - **약점 타격 성공률 (15점)**: 목덜미 처치(4점) + 눈 기절(2점), 최대 15점

---

## 저장소 구성

```text
.
├── index.html          # 메인 엔트리, 조사병단 전술 HUD, 캘리브레이션, 100점 결과 리포트
├── css/
│   └── style.css       # 전술 HUD 및 반응형/태블릿 UI 스타일
├── js/
│   ├── main.js         # 60fps 메인 루프, 3가지 훈련 모드, 난이도(1~10), 세션/예외 관리
│   ├── world.js        # 150m 성벽 스폰, 40×600m 중앙 대로, InstancedMesh 건물 + AABB 충돌 + 파티클 풀
│   ├── physics.js      # deltaTime 와이어 스윙 물리, 궤도 보정, Edge-Panning, 초경질 쌍검
│   ├── titans.js       # 15m 거인 8마리 상태 머신, 목덜미(18m/s+)/눈 독립 Hitbox, 자동 베기
│   ├── vmi.js          # 파랑/주황/빨강 1:1 색상 표적, 2단계 반응속도, 100점 평가 리포트
│   ├── handTracker.js  # MediaPipe HandLandmarker 양손 21관절, 히스테리시스, 4단계 캘리브레이션
│   ├── input.js        # 웹캠 / PC 마우스+키보드 / 태블릿 터치 통합 입력 컨트롤러
│   └── audio.js        # Web Audio API 절차적 효과음 합성기
├── PROMPT.md           # 원본 설계 프롬프트
├── README.md           # 프로젝트 안내 및 실행 가이드
├── LICENSE             # MIT License
└── .gitignore
```

---

## 조작 방법

| 입력 모드 | 왼손 와이어 (파랑) | 오른손 와이어 (주황) | 양손 부스터 (빨강) | 시선 / 이동 |
| :--- | :--- | :--- | :--- | :--- |
| **웹캠** | 왼손 주먹 쥐기 / 펴기 | 오른손 주먹 쥐기 / 펴기 | 양손 동시 주먹 | 화면 외곽 15% Edge-Panning + 레일 보조 |
| **PC** | 마우스 좌클릭 | 마우스 우클릭 | `Space` 또는 양클릭 | 마우스 이동 / `Q`·`E` 회전 / `WASD` 이동 / `Shift` 가속 / `ESC` 일시정지 |
| **태블릿** | 좌측 파랑 터치 패드 | 우측 주황 터치 패드 | 중앙 빨강 부스터 버튼 | 화면 드래그로 시선 회전 |

---

## 로컬 실행 방법

웹캠(`getUserMedia`)과 ES Modules 로딩을 위해 로컬 HTTP 서버로 실행하세요.

```bash
python3 -m http.server 8000
```

브라우저에서 `http://localhost:8000` 접속 후 바로 플레이할 수 있습니다.
