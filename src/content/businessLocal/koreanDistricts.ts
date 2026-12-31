/**
 * Cities, counties and districts, so that a place can be told from an ordinary word (2026-12-31).
 *
 * "하수구" ends like a district and "수리" like a village. What the shop wrote freely is therefore only read as a place when the name is
 * on this list, or stands right behind one that is.
 */
const LISTED: Readonly<Record<string, string>> = {
  서울: '종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구',
  부산: '중구 서구 동구 영도구 부산진구 동래구 남구 북구 해운대구 사하구 금정구 강서구 연제구 수영구 사상구 기장군',
  대구: '중구 동구 서구 남구 북구 수성구 달서구 달성군 군위군',
  인천: '중구 동구 미추홀구 연수구 남동구 부평구 계양구 서구 제물포구 영종구 검단구 서해구 강화군 옹진군',
  광주: '동구 서구 남구 북구 광산구',
  대전: '동구 중구 서구 유성구 대덕구',
  울산: '중구 남구 동구 북구 울주군',
  세종: '',
  수원: '장안구 권선구 팔달구 영통구', 성남: '수정구 중원구 분당구', 안양: '만안구 동안구', 안산: '상록구 단원구', 고양: '덕양구 일산동구 일산서구',
  용인: '처인구 기흥구 수지구', 부천: '원미구 소사구 오정구', 화성: '만세구 효행구 병점구 동탄구', 청주: '상당구 서원구 흥덕구 청원구', 천안: '동남구 서북구', 전주: '완산구 덕진구',
  포항: '남구 북구', 창원: '의창구 성산구 마산합포구 마산회원구 진해구',
};
const CITIES = '의정부 광명 평택 동두천 과천 구리 남양주 오산 시흥 군포 의왕 하남 파주 이천 안성 김포 양주 포천 여주 춘천 원주 강릉 동해 태백 속초 삼척 충주 제천 공주 보령 아산 서산 논산 계룡 당진 군산 익산 정읍 남원 김제 목포 여수 순천 나주 광양 경주 김천 안동 구미 영주 영천 상주 문경 경산 진주 통영 사천 김해 밀양 거제 양산 제주 서귀포'.split(' ');
const COUNTIES = '연천군 가평군 양평군 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군 양양군 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군 금산군 부여군 서천군 청양군 홍성군 예산군 태안군 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군 의령군 함안군 창녕군 남해군 하동군 산청군 함양군 거창군 합천군'.split(' ');

/** These mean nothing but the place: "부산에서", unlike "구리 배관" (copper) or "공주님". */
const PLAIN = new Set(['서울', '부산', '대구', '인천', '대전', '울산', '세종', '수원', '성남', '안양', '안산', '용인', '부천', '청주', '천안', '전주', '포항', '창원']);
const PROVINCES = new Set(['경기', '경기도', '강원', '강원도', '충북', '충청북도', '충남', '충청남도', '전북', '전라북도', '전남', '전라남도', '경북', '경상북도', '경남', '경상남도', '강원특별자치도', '전북특별자치도', '제주특별자치도']);

const districts = new Map<string, string[]>();
for (const [city, names] of Object.entries(LISTED)) for (const name of names.split(' ').filter(Boolean)) districts.set(name, [...(districts.get(name) ?? []), city]);
for (const name of COUNTIES) districts.set(name, []);
const cities = new Set([...Object.keys(LISTED), ...CITIES]);

/** Names every tag and title is checked against: a shop in 부산 has no use for "강남구". */
export const DISTRICT_NAMES: readonly string[] = [...districts.keys()];
export const PLAIN_CITIES: ReadonlySet<string> = PLAIN;

export const isDistrict = (word: string): boolean => districts.has(word);
export const isProvince = (word: string): boolean => PROVINCES.has(word);

/** "부산광역시" and "수원시" become "부산" and "수원"; '' when the word is no city. A short name with a second meaning needs `sure`. */
export function cityOf(word: string, sure: boolean): string {
  const short = word.replace(/(?:특별자치시|특별자치도|특별시|광역시)$/u, '').replace(/(?<=[가-힣]{2})시$/u, '');
  if (!cities.has(short)) return '';
  return sure || short !== word || PLAIN.has(short) ? short : '';
}

/** The city a district lies in: known when there is only one, or when one of them is written elsewhere. */
export function cityOfDistrict(district: string, written = ''): string {
  const where = districts.get(district) ?? [];
  return where.length === 1 ? where[0]! : where.find((city) => written.includes(city)) ?? '';
}
