# 회사 PC Antigravity 세팅 체크리스트

## 1. Antigravity 설치 및 로그인
- [ ] 회사 PC에 Antigravity 설치
- [ ] Google 계정으로 로그인

## 2. 플러그인 설치 및 활성화
- [ ] **Plugins / Marketplace**에서 `data-agent-kit-plugin` 검색 후 설치
- [ ] 내장 플러그인 목록에서 `swarm` 활성화
- [ ] *(GCP/BigQuery 사용 시)* 채팅에 `"DAK 설정해줘"` 입력하여 GCP 프로젝트·리전 및 `gcloud auth` 인증 진행

## 3. 권한 및 실행 설정 맞추기 (Settings)
- [ ] **Permission Preset**: `Turbo` *(회사 보안 정책에 따라 조정 가능)*
- [ ] **Auto Execution**: `Eager` *(Turbo 선택 시 자동 반영)*
- [ ] **Terminal Sandbox**: 끔 (`false`)
- [ ] **Non-Workspace File Access**: 허용 (`Allow`)

## 4. 작업 프로젝트 가져오기
- [ ] 현재 작업 중인 저장소(`은목AI`)를 회사 PC에 `git clone`
- [ ] 워크스페이스로 열어서 작업 이어가기
