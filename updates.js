(function () {
  'use strict';

  // 새 기능을 배포할 때마다 VERSION 날짜/번호를 올리면, 아직 안 본 이용자에게 최초 1회 자동 안내 팝업이 뜹니다.
  // activeFrom('YYYY-MM-DD')가 지정된 항목은 해당 날짜 00:00부터 자동으로 노출 및 팝업됩니다.
  const STORAGE_KEY = 'minsok_seen_update_version';

  const UPDATE_RELEASES = [
    {
      version: '2027-01-01-v1',
      activeFrom: '2027-01-01',
      date: '2027.01.01',
      badge: 'NEW',
      title: '2027년 새해 연차 오픈 · 개인 총 연차 입력 & 남은 연차 자동 계산',
      items: [
        {
          icon: '🎯',
          head: '내 올해 총 연차 입력하고 남은 연차 바로 확인',
          desc: '연차 관리 화면 상단에서 본인의 2027년 총 연차 개수를 입력·저장하면, 올해 사용한 일수와 남은 연차·사용률이 자동으로 계산되어 표시됩니다.'
        },
        {
          icon: '🔄',
          head: '새해 연차 0일부터 자동 시작',
          desc: '1월 1일 새해를 맞아 올해 사용 일수가 자동으로 초기화되었습니다. 작년 연차 기록은 연도 선택에서 언제든 다시 조회할 수 있습니다.'
        }
      ]
    },
    {
      version: '2026-12-29-v1',
      date: '2026.12.29',
      badge: 'NEW',
      title: '냉동한돈 외부창고 재고 칸 추가 · 회사+외부 합산 보충 알림',
      items: [
        {
          icon: '🏭',
          head: '냉동한돈 [회사] / [외부] 창고 재고 나란히 입력',
          desc: '냉동한돈 표에서 품목별로 회사 보유 재고 옆에 [외부] 창고 수량(숫자)을 나란히 입력·관리할 수 있습니다. 오늘 변경된 외부창고 수량도 상단 오늘 변경 카드에 함께 표시됩니다.'
        },
        {
          icon: '📦',
          head: '회사 + 외부 합산 재고 기준 [보충 필요] 자동 표시 & 외부창고 필터',
          desc: '회사 재고와 외부창고 재고를 합산해 보유 재고가 있으면 쇼핑몰 수량 부족 시 [보충 필요]로 자동 안내합니다. 상단 [외부창고] 필터 버튼으로 외부 보관 품목만 한눈에 모아볼 수 있습니다.'
        }
      ]
    },
    {
      version: '2026-12-22-v3',
      date: '2026.12.22',
      badge: '이전',
      title: '반품접수 고객불만 접수대장 엑셀 변환 · 바로 인쇄 추가 & 화면 정리',
      items: [
        {
          icon: '📊',
          head: '반품접수 [엑셀] 버튼 추가 (고객불만 접수대장 변환 · 바로 인쇄)',
          desc: '반품 접수 카드에서 [엑셀] 버튼을 누르면 등록한 내용과 한우/한돈 · 카카오채널/전화 체크 표시, 첨부 사진이 양식에 딱 맞게 들어간 고객불만 접수대장 엑셀(.xlsx)로 저장할 수 있습니다. 확인 창에서 [바로 인쇄] 버튼으로 A4 1장 출력도 바로 가능합니다.'
        },
        {
          icon: '✏️',
          head: '반품접수 화면 정리 ([복사] 버튼 제거 · [처리방법] → [조치내용])',
          desc: '반품 접수 카드의 [복사] 버튼을 없애고 [엑셀] 버튼으로 교체했으며, 반품 접수 등록 및 카드의 [처리방법] 항목을 [조치내용]으로 통일했습니다.'
        }
      ]
    },
    {
      version: '2026-12-22-v2',
      date: '2026.12.22',
      badge: '이전',
      title: '연차 사용 일수 자동 집계 · 회사 규정 반영 · 연차 바로 수정',
      items: [
        {
          icon: '📊',
          head: '올해 내 사용 연차 자동 집계 (매년 1월 1일 초기화)',
          desc: '연차 관리 화면 상단에서 올해 사용한 총 연차·반차(0.5일) 일수를 한눈에 확인할 수 있습니다. 매년 1월 1일이 되면 새해 사용 일수가 자동으로 0일부터 다시 집계되며, 연도를 바꿔 지난 기록도 조회할 수 있습니다.'
        },
        {
          icon: '🗓️',
          head: '회사 근무 규정 반영 (토요일 포함 · 5주차 토요일/공휴일 1.5일)',
          desc: '토요일도 근무일로 포함되어 연차·반차 등록이 가능하며, 일요일은 휴무로 자동 제외됩니다. 5주차 토요일(매월 29~31일 토요일) 또는 공휴일에 연차를 사용하면 1.5일로 자동 계산되며, 해당 날짜에는 반차 사용이 제한됩니다.'
        },
        {
          icon: '✏️',
          head: '등록한 연차 바로 수정 기능 추가',
          desc: '이제 연차 날짜나 구분(연차·오전반차·오후반차)·메모를 바꿀 때 삭제 후 다시 등록하지 않아도 [수정] 버튼으로 바로 고쳐 저장할 수 있습니다.'
        }
      ]
    },
    {
      version: '2026-12-22-v1',
      date: '2026.12.22',
      badge: '이전',
      title: '배송스케쥴 · 연차 캘린더 공휴일 자동 표시 추가',
      items: [
        {
          icon: '📅',
          head: '배송스케쥴 · 연차 캘린더 공휴일 한눈에 표시',
          desc: '배송스케쥴 캘린더와 연차 캘린더에서 법정 공휴일·대체공휴일·임시공휴일이 빨간 날짜와 공휴일 이름으로 표시됩니다. 날짜를 선택하면 상단 제목 옆에서도 전체 공휴일 이름을 바로 확인할 수 있습니다.'
        },
        {
          icon: '🔄',
          head: '정부 지정 대체·임시공휴일 자동 반영',
          desc: '정부 공식 월력요항 기반 공휴일 데이터와 자동 연동되어, 앞으로 임시공휴일이나 대체공휴일이 새로 지정되어도 별도 수정 없이 캘린더에 자동으로 반영됩니다.'
        }
      ]
    },
    {
      version: '2026-12-17-v1',
      date: '2026.12.17',
      badge: '이전',
      title: '알림 업무완료 전 수정 기능 추가 · 반차 시간별 휴무 · 재고 개선',
      items: [
        {
          icon: '✏️',
          head: '알림 업무완료 전 내용 · 전파 대상 수정 가능',
          desc: '알림 탭에서 아직 업무완료 처리되지 않은 알림 카드를 눌러 펼치면 [수정] 버튼이 표시됩니다. 작성자 본인과 관리자는 알림 본문 내용과 전파 대상(전체·배송·냉동·민속마감·택배)을 바로 고쳐 저장할 수 있으며, 업무완료 처리 후에는 수정 버튼이 사라져 완료된 기록이 안전하게 유지됩니다.'
        },
        {
          icon: '🕒',
          head: '오전반차 · 오후반차 시간별 휴무 자동 표시',
          desc: '오전반차는 오전(~11:59), 오후반차는 오후(12:00~) 시간대에 맞춰 자동으로 휴무 상태가 표시되도록 개선했습니다.'
        },
        {
          icon: '📦',
          head: '재고 현황 오늘 변경 품목 표시 및 필터 문구 통일',
          desc: '냉동 한돈에서 오늘 수량이 바뀐 품목과 직전 수량을 바로 확인할 수 있게 추가했고, 재고 필터 버튼 문구(수정 품목 · 재고 품목 · 보충 필요 품목)를 보기 쉽게 정리했습니다.'
        }
      ]
    },
    {
      version: '2026-12-14-v1',
      date: '2026.12.14',
      badge: '이전',
      title: '짝갈비 발주·공지 저장 안정화 (사라짐·되살아남 현상 해결)',
      items: [
        {
          icon: '🛡️',
          head: '짝갈비 발주가 사라지거나 완료건이 되살아나던 문제 해결',
          desc: '여러 PC·스마트폰에서 동시에 쓰거나 앱을 새로 열 때, 예전 화면 내용이 서버를 덮어써서 새로 등록한 발주가 사라지거나 배정완료한 발주가 다시 미완료로 돌아오는 현상이 있었습니다. 이제는 저장할 때마다 서버의 최신 목록을 확인한 뒤 바꾼 1건만 반영하므로 다른 사람의 작업이 지워지지 않습니다.'
        },
        {
          icon: '📢',
          head: '짝갈비 공지 · 생고기 공지 · 댓글 · 업체 설정도 같은 방식으로 안전하게 저장',
          desc: '짝갈비 배송 공지, 생고기 공지, 공지 댓글, 업체·지역 설정도 동일하게 최신 내용을 확인한 뒤 저장하도록 개선했습니다.'
        },
        {
          icon: '📶',
          head: '인터넷이 불안정할 때는 저장하지 않고 안내',
          desc: '연결이 끊긴 상태에서 등록하면 예전처럼 나중에 몰래 덮어쓰지 않고 "인터넷 연결 확인 후 다시 시도" 안내가 뜹니다. 작성하던 내용은 입력칸에 그대로 남아 있으니 연결 후 다시 눌러 주세요.'
        }
      ]
    },
    {
      version: '2026-12-09-v1',
      date: '2026.12.09',
      badge: '이전',
      title: '배송스케쥴 일정 양식 규격화 · 한우스펙 알림 바로 이동',
      items: [
        {
          icon: '📅',
          head: '배송스케쥴 일정 양식 통일 (업체(지역)-기사)',
          desc: '[+ 일정추가] 및 수정 화면이 업체 · 지역 · 기사 · 냉장/냉동(버튼 선택) · 품목 · 수량/중량 · 메모 항목으로 정리되었습니다. 캘린더에는 항상 [업체(지역)-기사] 형태로 통일되어 표시되고, 상세 화면과 우측 목록에서 품목·수량/중량·냉장/냉동을 한눈에 볼 수 있습니다.'
        },
        {
          icon: '🔔',
          head: '한우스펙&발주 알림 클릭 시 해당 페이지로 바로 이동',
          desc: '등급판정서(사진·비고) · 당일 가공 스펙 · 소머리 스펙 · 당일 생산분 발주 중 어디서 알림이 오든 알림을 누르면 정확히 그 페이지로 열립니다. 등급판정서 비고 알림에도 작성한 내용이 바로 표시됩니다.'
        },
        {
          icon: '📄',
          head: '등급판정서 최신 사진 상단 표시 & 짝갈비·생고기 권한 개선',
          desc: '최근에 올린 등급판정서 사진이 맨 위에 [최신] 배지와 함께 올라오며, 짝갈비/생고기 수정 권한이 있는 직원도 짝갈비·생고기 공지를 수정할 수 있게 개선했습니다.'
        }
      ]
    },
    {
      version: '2026-12-08-v1',
      date: '2026.12.08',
      badge: '이전',
      title: '배송 알림 → 캘린더 바로 등록 · 배송스케쥴 개편 · 자동 업데이트',
      items: [
        {
          icon: '🚚',
          head: '알림 [배송] 버튼 추가 & 업무완료 시 배송스케쥴 캘린더 바로 등록',
          desc: '알림 필터와 전파 대상에 [배송] 버튼을 추가하고 불필요한 미확인·긴급 버튼을 정리했습니다. [배송] 알림에서 [업무완료]를 누르면 배송스케쥴 캘린더에 바로 일정을 추가하는 팝업이 뜨며, 처리완료된 카드는 자동으로 깔끔하게 접힙니다. (카드를 누르면 언제든 다시 펼쳐 수정·취소·삭제 가능)'
        },
        {
          icon: '📅',
          head: '배송스케쥴 [일정] 영역 확장 & 캘린더 배색 통일',
          desc: '우측 [배송대기] 작성란을 없애고 [일정] 영역을 아래 끝까지 넓혔습니다. 캘린더 일정 배색도 연차 캘린더의 연차 배색과 같은 차분한 회색 톤으로 통일하고, 스마트폰에서도 일정 글자가 잘리지 않도록 개선했습니다.'
        },
        {
          icon: '↩️',
          head: '알림 처리완료 취소 & 새 버전 자동 적용',
          desc: '실수로 누른 [업무완료]는 [처리완료] 버튼을 다시 눌러 되돌릴 수 있으며(함께 등록된 캘린더 일정도 같이 취소), 앞으로 앱이 업데이트되면 별도로 새로고침하지 않아도 자동으로 최신 화면이 적용됩니다.'
        }
      ]
    },
    {
      version: '2026-12-03-v4',
      date: '2026.12.03',
      badge: '이전',
      title: '연차 캘린더 심플 3색 개편 (연차 · 오전반차 · 오후반차)',
      items: [
        {
          icon: '🗓️',
          head: '연차 캘린더 3색 구분으로 한눈에 깔끔하게',
          desc: '사람마다 다르던 여러 색상을 없애고 연차(회색) · 오전반차(하늘) · 오후반차(앰버) 3가지 색으로 통일했습니다. 달력 오른쪽 위 작은 범례에서 색 구분을 바로 확인할 수 있습니다.'
        },
        {
          icon: '🎨',
          head: '개인별 화면 테마(화이트 / 네이비) & 전체 화면 깔끔 리디자인',
          desc: '상단 [네이비 / 화이트] 버튼이나 [알림 설정]에서 본인 기기 화면 색상을 고를 수 있고, 알림·반품·한우스펙·재고·짝갈비 화면도 보기 편하게 정리했습니다.'
        },
        {
          icon: '📳',
          head: '알림 간소화 및 전파 진동 강화',
          desc: '알림 상단 빨간 미완료 카드와 긴급 구분을 없애고, 모든 일반 전파 알림에 강한 3연속 진동이 울리도록 개선했습니다.'
        }
      ]
    },
    {
      version: '2026-12-03-v3',
      date: '2026.12.03',
      badge: '이전',
      title: '전체 화면 깔끔 리디자인 · 개인별 화이트/네이비 테마 · 진동 강화',
      items: [
        {
          icon: '🎨',
          head: '개인별 화면 테마 선택 (미니멀 화이트 / 네이비 프로)',
          desc: '상단의 [네이비 / 화이트] 버튼이나 [알림 설정 → 화면 테마]에서 본인 기기에 맞는 화면 색상을 자유롭게 골라 쓸 수 있습니다.'
        },
        {
          icon: '✨',
          head: '전체 화면 간결하게 정리 (알림 · 반품 · 한우스펙 · 짝갈비)',
          desc: '알록달록한 색상과 불필요한 안내 문구를 덜어내고, 알림 카드와 반품·발주·짝갈비 화면을 깔끔한 화이트 톤과 선형 아이콘으로 통일했습니다.'
        },
        {
          icon: '🔎',
          head: '가공스펙 [특이사항] · 재고 [충분 / 보충 필요] 강조 & 냉동재고 표 개편',
          desc: '가공스펙의 특이사항과 재고의 충분·보충 필요 상태가 한눈에 들어오도록 강조했습니다. 냉동한우·냉동한돈도 냉장한돈과 같은 깔끔한 표(순서변경 지원)로 개편하고 등급판정서 등록창도 기본 접힘으로 바꿨습니다.'
        },
        {
          icon: '📳',
          head: '알림 상단 미완료 배너 제거 · 긴급 통합 & 일반 알림 진동 강화',
          desc: '알림 상단의 빨간 미완료 카드와 긴급 선택을 없애고, 모든 일반 전파 알림에 기존 긴급과 같은 강한 3연속 진동이 울리도록 개선했습니다.'
        }
      ]
    },
    {
      version: '2026-12-03-v2',
      date: '2026.12.03',
      badge: '이전',
      title: '냉장한돈 실시간 재고 연동 · 알림 접기/펼치기 · 반품 완료 취소',
      items: [
        {
          icon: '📦',
          head: '재고 메뉴 개편 & 냉장한돈 실시간 비교 추가',
          desc: '하단 탭 이름이 [재고]로 바뀌고, 냉장한돈 · 냉동한우 · 냉동한돈 순으로 구성되었습니다. 냉장한돈은 5분마다 보유 재고와 쇼핑몰 수량을 비교해 품목별 기준 이하일 때 보충 필요 품목을 바로 알려줍니다.'
        },
        {
          icon: '📢',
          head: '알림 작성창 접기 & 알림글 한 줄 보기/펼치기',
          desc: '알림 작성창이 기본으로 접혀 있고, 각 알림글도 1줄 요약 카드로 깔끔하게 줄어들어 클릭 시 전체 내용·사진·댓글이 펼쳐집니다. 업무완료 버튼은 펼치지 않아도 바로 누를 수 있습니다.'
        },
        {
          icon: '↩️',
          head: '반품관리 [처리완료 취소] 추가 & 탭 이름 정리',
          desc: '반품 접수·반품처리에서 처리완료를 실수로 눌렀을 때 [완료 취소] 버튼으로 다시 미완료 상태로 되돌릴 수 있습니다. 현장 반품처리 탭 이름도 [반품처리]로 간결하게 정리했습니다.'
        },
        {
          icon: '🔒',
          head: '카테고리별 권한(차단 · 열람 · 수정) 전체 정비',
          desc: '배송스케쥴·한우스펙&발주·재고·짝갈비/생고기·반품관리 전체에서 차단·열람 전용·수정 권한이 화면과 버튼에 정확하게 반영되도록 개선했습니다.'
        }
      ]
    },
    {
      version: '2026-12-03-v1',
      date: '2026.12.03',
      badge: '이전',
      title: '화면 간소화 · 반품 사진 확대 · 재고 5분 자동 연동',
      items: [
        {
          icon: '✅',
          head: '알림 탭 버튼 깔끔하게 정리 (업무완료 / 처리완료)',
          desc: '불필요한 확인 버튼과 확인 인원 표시를 없애고, 업무완료·처리완료 버튼만 남겨 한눈에 보기 쉬워졌습니다.'
        },
        {
          icon: '📱',
          head: '발주·반품 4개 페이지 입력창 접기/펼치기',
          desc: '당일 생산분 발주·짝갈비 발주·반품 접수·현장 반품처리의 입력창이 기본으로 접혀 있어 스마트폰에서도 목록이 바로 보입니다. 필요할 때 상단 + 추가 버튼으로 열어 작성하세요.'
        },
        {
          icon: '🔍',
          head: '반품 사진 최대 400% 확대 보기 지원',
          desc: '등급판정서처럼 반품 사진도 버튼(+/-), 더블 탭, 두 손가락 확대 및 드래그 이동으로 라벨과 중량을 크게 확인할 수 있습니다.'
        },
        {
          icon: '❄️',
          head: '냉동재고 쇼핑몰 5분 자동 동기화',
          desc: '냉동재고 탭에서 쇼핑몰 실시간 재고와 시각이 5분마다 자동 최신화되어 보충 필요 품목을 바로 확인할 수 있습니다.'
        }
      ]
    },
    {
      version: '2026-12-02-v2',
      date: '2026.12.02',
      badge: '이전',
      title: '편의 기능 및 알림·반품·냉동재고 대폭 개선',
      items: [
        {
          icon: '❄️',
          head: '냉동재고 ↔ 쇼핑몰 실시간 재고 자동 비교',
          desc: '냉동재고(한우·한돈)에 재고가 있는데 쇼핑몰 재고가 15개 미만(한돈 삼겹은 55개 미만)이면 자동으로 보충 필요 품목을 알려줍니다.'
        },
        {
          icon: '🚚',
          head: '배송대기 배차완료 확인 + 캘린더 일정 자동 등록',
          desc: '배차완료 버튼을 누르면 선택한 내용을 한 번 더 확인하고 바로 캘린더 일정을 등록할 수 있습니다. 배차 취소 시 등록된 일정도 함께 삭제됩니다.'
        },
        {
          icon: '↩️',
          head: '반품관리 한우·한돈 선택 & 엑셀(사진 포함) 변환',
          desc: '반품 접수·현장 반품처리에 한우/한돈 버튼이 추가되었고, 현장 반품 카드에서 사진이 포함된 고객불만접수 처리대장 엑셀(.xlsx)을 바로 내려받을 수 있습니다.'
        },
        {
          icon: '🔔',
          head: 'PC·스마트폰 알림 푸시 개선',
          desc: 'PC 알림이 위로 쌓이지 않고 최신 1건만 5초 뒤 자동으로 내려가며, PC·스마트폰에서 알림을 누르면 해당 페이지로 바로 이동합니다.'
        },
        {
          icon: '💬',
          head: '댓글 삭제 확인 팝업 & 민속마감 창 확대',
          desc: '댓글 X 버튼을 실수로 눌러 바로 지워지지 않도록 확인창을 추가했고, 배송스케쥴 민속마감 팝업을 한눈에 보기 쉽게 키웠습니다.'
        }
      ]
    },
    {
      version: '2026-12-01',
      date: '2026.12.01',
      badge: '이전',
      title: '사진 첨부 · 요약 바 · 통합 검색 추가',
      items: [
        {
          icon: '📷',
          head: '알림·댓글 24시간 사진 첨부 및 사진 저장 버튼',
          desc: '알림과 6개 카드 댓글에 사진을 올릴 수 있고, 사진 확대 화면에서 바로 저장할 수 있습니다.'
        },
        {
          icon: '🔍',
          head: '출근 요약 바 · 전체 통합 검색 · 한줄 댓글',
          desc: '상단에서 미확인 알림·미완료 반품·오늘 휴무를 한눈에 보고, 전체 업무를 키워드로 빠르게 검색할 수 있습니다.'
        },
        {
          icon: '📌',
          head: '공지 이월/고정/확인 팝업 & 보관기간 60일 확대',
          desc: '중요 공지를 놓치지 않게 상단 고정·확인 팝업을 추가하고 주요 기록 보관 기간을 60일로 늘렸습니다.'
        }
      ]
    }
  ];

  let lastAutoOpenedVersion = '';
  let renderedModalVersion = '';

  function getLocalTodayKey() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function getActiveReleases() {
    const todayKey = getLocalTodayKey();
    return UPDATE_RELEASES.filter(function (rel) {
      return !rel.activeFrom || todayKey >= rel.activeFrom;
    });
  }

  function getLatestActiveVersion() {
    const active = getActiveReleases();
    return active.length > 0 ? active[0].version : '';
  }

  function hasUnreadUpdate() {
    try {
      const latest = getLatestActiveVersion();
      return !!latest && localStorage.getItem(STORAGE_KEY) !== latest;
    } catch (e) {
      return false;
    }
  }

  function markUpdateSeen() {
    try {
      const latest = getLatestActiveVersion();
      if (latest) localStorage.setItem(STORAGE_KEY, latest);
    } catch (e) {}
    syncHeaderBadge();
  }

  function syncHeaderBadge() {
    const dot = document.getElementById('updatesUnreadDot');
    if (dot) {
      dot.classList.toggle('hidden', !hasUnreadUpdate());
    }
  }

  function ensureModal() {
    const latest = getLatestActiveVersion();
    let modal = document.getElementById('appUpdatesModal');
    if (modal && renderedModalVersion === latest) return modal;
    if (modal) {
      modal.remove();
    }
    renderedModalVersion = latest;

    modal = document.createElement('div');
    modal.id = 'appUpdatesModal';
    modal.className = 'hidden fixed inset-0 z-[75] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4';

    const activeReleases = getActiveReleases();
    const sectionsHtml = activeReleases.map(function (rel, idx) {
      const isLatest = idx === 0;
      const badgeLabel = isLatest ? 'NEW' : '이전';
      const itemsHtml = rel.items.map(function (it) {
        return `
          <div class="rounded-2xl border ${isLatest ? 'border-slate-200 bg-white' : 'border-slate-100 bg-slate-50/70'} p-3 flex items-start gap-2.5">
            <span class="text-base leading-none mt-0.5 shrink-0">${it.icon}</span>
            <div class="min-w-0 space-y-0.5">
              <p class="text-xs sm:text-[13px] font-extrabold text-slate-900">${it.head}</p>
              <p class="text-[11px] sm:text-xs font-medium text-slate-600 leading-relaxed">${it.desc}</p>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="space-y-2">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isLatest ? 'bg-[#B30E2A] text-white' : 'bg-slate-200 text-slate-600'}">${badgeLabel}</span>
            <span class="text-xs font-extrabold text-slate-500">${rel.date}</span>
            <span class="text-xs sm:text-sm font-extrabold text-slate-900">${rel.title}</span>
          </div>
          <div class="space-y-2">${itemsHtml}</div>
        </div>
      `;
    }).join('<hr class="border-slate-100 my-1" />');

    modal.innerHTML = `
      <div class="w-full max-w-[520px] max-h-[88vh] bg-white rounded-3xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        <div class="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-2 shrink-0 bg-gradient-to-r from-rose-50/70 to-white">
          <div>
            <h3 class="text-base font-extrabold text-slate-900">🎉 민속 알림 업데이트 소식</h3>
            <p class="text-[11px] font-semibold text-slate-500 mt-0.5">새로 추가되거나 편리해진 기능을 쉽게 정리해 드립니다.</p>
          </div>
          <button type="button" id="appUpdatesCloseX" class="w-8 h-8 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 font-bold cursor-pointer shrink-0">✕</button>
        </div>

        <div class="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          ${sectionsHtml}
        </div>

        <div class="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <span class="text-[11px] font-semibold text-slate-400">상단 '🆕 업데이트' 버튼으로 언제든 다시 볼 수 있어요.</span>
          <button type="button" id="appUpdatesConfirmBtn" class="px-4 py-2 rounded-xl bg-[#B30E2A] hover:bg-[#960B22] text-white text-xs font-extrabold shadow-sm cursor-pointer transition shrink-0">확인했어요</button>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeAndMark = function () {
      markUpdateSeen();
      modal.classList.add('hidden');
    };
    modal.querySelector('#appUpdatesCloseX').addEventListener('click', closeAndMark);
    modal.querySelector('#appUpdatesConfirmBtn').addEventListener('click', closeAndMark);
    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeAndMark();
    });
    return modal;
  }

  function openModal() {
    const modal = ensureModal();
    markUpdateSeen();
    modal.classList.remove('hidden');
  }

  function checkAutoOpen() {
    syncHeaderBadge();
    const latest = getLatestActiveVersion();
    if (!latest || lastAutoOpenedVersion === latest) return;
    if (!hasUnreadUpdate()) return;
    lastAutoOpenedVersion = latest;
    setTimeout(function () {
      const confirmModal = document.getElementById('confirmModal');
      if (confirmModal && !confirmModal.classList.contains('hidden')) return;
      openModal();
    }, 450);
  }

  function init() {
    const btn = document.getElementById('openUpdatesModalBtn');
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = '1';
      btn.addEventListener('click', openModal);
    }
    syncHeaderBadge();
  }

  window.MinsokUpdates = {
    init: init,
    open: openModal,
    checkAutoOpen: checkAutoOpen
  };
})();

