# 회사 PC Antigravity 세팅 및 작업 메모

## 1. Antigravity 설치 및 로그인
- [ ] 회사 PC에 Antigravity 설치
- [ ] Google 계정으로 로그인

## 2. 플러그인 설치 및 활성화
- [ ] **Plugins / Marketplace**에서 `data-agent-kit-plugin` 검색 후 설치
- [ ] 내장 플러그인 목록에서 `swarm` 활성화
- [ ] *(GCP/BigQuery 사용 시)* 채팅에 `"DAK 설정해줘"` 입력하여 GCP 프로젝트·리전 및 `gcloud auth` 인증 진행 *(안 쓰면 생략 가능)*

## 3. 권한 및 실행 설정 맞추기 (Settings)
- [ ] **Permission Preset**: `Turbo` *(회사 보안 정책에 따라 조정 가능)*
- [ ] **Auto Execution**: `Eager` *(Turbo 선택 시 자동 반영)*
- [ ] **Terminal Sandbox**: 끔 (`false`)
- [ ] **Non-Workspace File Access**: 허용 (`Allow`)

## 4. Git 연결 및 작업 프로젝트 가져오기
- [ ] 회사 PC에 [Git for Windows](https://git-scm.com/downloads/win) 설치 *(이미 설치되어 있으면 생략, 기본 옵션으로 Git Credential Manager 포함)*
- [ ] 터미널(PowerShell)에서 저장소 클론:
  ```powershell
  git clone https://github.com/bym2320-web/minsok.git c:\은목AI
  ```
- [ ] 브라우저로 GitHub 로그인 창이 뜨면 계정(`bym2320-web`)으로 로그인
- [ ] 최초 1회 Git 작성자 정보 등록:
  ```powershell
  git config --global user.name "이름"
  git config --global user.email "GitHub이메일"
  ```
- [ ] Antigravity에서 `c:\은목AI` 폴더를 워크스페이스로 열기

> *명령어가 번거로우면 **GitHub Desktop**을 설치해 로그인 후 `minsok` 저장소를 받아도 동일합니다.*

## 5. 참고사항 (대화 기록 관련)
- 옆 사이드바의 대화 기록(Conversations)은 각 PC 로컬에 저장되므로 **회사 PC로 자동 동기화되지 않습니다.**
- 이어서 봐야 할 중요 결정 사항이나 작업 요약은 프로젝트 폴더 안에 마크다운 파일로 정리해 Git에 올려두면 회사 PC에서도 바로 이어서 작업할 수 있습니다.
