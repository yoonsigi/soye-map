import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, onSnapshot, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Search, MapPin, X, ChevronDown, Trash2, Plus, Loader2, Lock, Settings } from 'lucide-react';

// ==========================================
// 설정
// ==========================================
const GOOGLE_MAPS_API_KEY = "AIzaSyAOIsNE7aywtBxk_6XvnioAEBv68MSHrN4";

const firebaseConfig = {
    apiKey: "AIzaSyAbrMOCOovGDPeMSC-bGu07s9-S7cj_y-Q",
    authDomain: "jpmap-e39fe.firebaseapp.com",
    projectId: "jpmap-e39fe",
    storageBucket: "jpmap-e39fe.firebasestorage.app",
    messagingSenderId: "319029547797",
    appId: "1:319029547797:web:7afaf901bad14f01fd8f1c"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// 도도부현 매핑 (영어 -> 한글)
const PREF_MAP = {
    "Hokkaido": "홋카이도", "Aomori": "아오모리현", "Iwate": "이와테현", "Miyagi": "미야기현",
    "Akita": "아키타현", "Yamagata": "야마가타현", "Fukushima": "후쿠시마현", "Ibaraki": "이바라키현",
    "Tochigi": "토치기현", "Gunma": "군마현", "Saitama": "사이타마현", "Chiba": "치바현",
    "Tokyo": "도쿄도", "Kanagawa": "가나가와현", "Niigata": "니가타현", "Toyama": "토야마현",
    "Ishikawa": "이시카와현", "Fukui": "후쿠이현", "Yamanashi": "야마나시현", "Nagano": "나가노현",
    "Gifu": "기후현", "Shizuoka": "시즈오카현", "Aichi": "아이치현", "Mie": "미에현",
    "Shiga": "시가현", "Kyoto": "교토부", "Osaka": "오사카부", "Hyogo": "효고현",
    "Nara": "나라현", "Wakayama": "와카야마현", "Tottori": "돗토리현", "Shimane": "시마네현",
    "Okayama": "오카야마현", "Hiroshima": "히로시마현", "Yamaguchi": "야마구치현", "Tokushima": "도쿠시마현",
    "Kagawa": "카가와현", "Ehime": "에히메현", "Kochi": "고치현", "Fukuoka": "후쿠오카현",
    "Saga": "사가현", "Nagasaki": "나가사키현", "Kumamoto": "구마모토현", "Oita": "오이타현",
    "Miyazaki": "미야자키현", "Kagoshima": "가고시마현", "Okinawa": "오키나와현"
};

const PREFECTURES = ["전체", ...Object.values(PREF_MAP).sort()];
const TAGS = ["🍣 스시", "🍜 라멘", "🥩 야키니쿠", "🍢 야키토리", "🍲 우동", "🍛 카레", "🍱 지역음식", "🏮 이자카야", "🍺 술집", "☕ 카페/디저트", "🗼 명소", "✨ 기타"];

// 주소에서 도도부현 추출
const extractPrefecture = (address) => {
    if (!address) return "기타";
    for (const [eng, kor] of Object.entries(PREF_MAP)) {
        if (address.toLowerCase().includes(eng.toLowerCase())) return kor;
    }
    return "기타";
};

export default function App() {
    // 상태
    const [user, setUser] = useState(null);
    const [places, setPlaces] = useState([]);
    const [loading, setLoading] = useState(true);

    // 비밀번호 관련
    const [isAuthorized, setIsAuthorized] = useState(false);
    const [dbPassword, setDbPassword] = useState(null);
    const [loadingSecurity, setLoadingSecurity] = useState(true);
    const [inputPassword, setInputPassword] = useState('');
    const [authError, setAuthError] = useState(null);
    const [showSettings, setShowSettings] = useState(false);
    const [newPassword, setNewPassword] = useState('');

    // 필터
    const [searchText, setSearchText] = useState('');
    const [filterPref, setFilterPref] = useState('전체');
    const [filterTag, setFilterTag] = useState(null);

    // 지도
    const mapRef = useRef(null);
    const [map, setMap] = useState(null);
    const [markers, setMarkers] = useState([]);
    const placesRef = useRef([]);

    // 장소 추가 모달
    const [showAddModal, setShowAddModal] = useState(false);
    const [newPlace, setNewPlace] = useState({ name: '', prefecture: '', lat: 0, lng: 0, tag: '✨ 기타', memo: '' });
    const [saving, setSaving] = useState(false);

    // 선택된 장소
    const [selectedPlace, setSelectedPlace] = useState(null);
    const [placeDetails, setPlaceDetails] = useState(null);
    const [loadingDetails, setLoadingDetails] = useState(false);

    // 수정 모달
    const [showEditModal, setShowEditModal] = useState(false);
    const [editPlace, setEditPlace] = useState(null);

    // Firebase 인증
    useEffect(() => {
        signInAnonymously(auth).catch(console.error);
        return onAuthStateChanged(auth, setUser);
    }, []);

    // 비밀번호 로드
    useEffect(() => {
        if (!user) return;
        const configRef = doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'config', 'security');
        return onSnapshot(configRef, (docSnap) => {
            if (docSnap.exists()) {
                const pass = docSnap.data().password;
                setDbPassword(pass);
                if (!pass || pass === "") setIsAuthorized(true);
            } else {
                setDbPassword("");
                setIsAuthorized(true);
            }
            setLoadingSecurity(false);
        }, () => setLoadingSecurity(false));
    }, [user]);

    // 데이터 동기화
    useEffect(() => {
        if (!user || !isAuthorized) return;
        const placesCol = collection(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places');
        return onSnapshot(placesCol, (snap) => {
            const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            setPlaces(data);
            placesRef.current = data;
            setLoading(false);
        }, (error) => {
            console.error('Firestore error:', error);
            setLoading(false);
            alert('데이터 로드 실패: ' + error.message);
        });
    }, [user, isAuthorized]);

    // 지도 초기화
    useEffect(() => {
        if (!mapRef.current || map || !isAuthorized) return;

        const initMap = () => {
            const newMap = new window.google.maps.Map(mapRef.current, {
                center: { lat: 36.5, lng: 138.0 },
                zoom: 6,
                mapTypeControl: false,
                streetViewControl: false,
                fullscreenControl: false,
                styles: [{ featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] }]
            });
            setMap(newMap);

            // 검색 자동완성
            const input = document.getElementById('place-search');
            if (input) {
                const autocomplete = new window.google.maps.places.Autocomplete(input, {
                    componentRestrictions: { country: 'jp' }
                });
                autocomplete.bindTo('bounds', newMap);
                autocomplete.addListener('place_changed', () => {
                    const place = autocomplete.getPlace();
                    if (!place.geometry) return;

                    // 중복 확인
                    const existing = placesRef.current.find(p => p.placeId === place.place_id || p.name === place.name);
                    if (existing) {
                        alert(`⚠️ 이미 등록된 장소입니다!\n\n이름: ${existing.name}\n태그: ${existing.tag}\n메모: ${existing.memo || '없음'}`);
                    }

                    const pref = extractPrefecture(place.formatted_address);
                    setNewPlace({
                        name: place.name || '',
                        prefecture: pref,
                        lat: place.geometry.location.lat(),
                        lng: place.geometry.location.lng(),
                        placeId: place.place_id || '',
                        tag: '✨ 기타',
                        memo: ''
                    });
                    setShowAddModal(true);
                    newMap.panTo(place.geometry.location);
                    newMap.setZoom(15);
                    input.value = '';
                });
            }
        };

        if (window.google?.maps) {
            initMap();
        } else {
            const script = document.createElement('script');
            script.src = `https://maps.googleapis.com/maps/api/js?key=${GOOGLE_MAPS_API_KEY}&libraries=places`;
            script.async = true;
            script.onload = initMap;
            document.head.appendChild(script);
        }
    }, [map, isAuthorized]);

    // 필터링된 장소
    const filteredPlaces = useMemo(() => {
        return places.filter(p => {
            const matchSearch = !searchText ||
                p.name?.toLowerCase().includes(searchText.toLowerCase()) ||
                p.memo?.toLowerCase().includes(searchText.toLowerCase());
            const matchPref = filterPref === '전체' || p.prefecture === filterPref;
            const matchTag = !filterTag || p.tag === filterTag;
            return matchSearch && matchPref && matchTag;
        }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [places, searchText, filterPref, filterTag]);

    // 태그별 개수 계산
    const tagCounts = useMemo(() => {
        const counts = {};
        places.forEach(p => {
            if (p.tag) {
                counts[p.tag] = (counts[p.tag] || 0) + 1;
            }
        });
        return counts;
    }, [places]);

    // 마커 업데이트
    useEffect(() => {
        if (!map) return;
        markers.forEach(m => m.setMap(null));

        // 태그에서 이모지 추출
        const getEmoji = (tag) => {
            if (!tag) return '📍';
            const match = tag.match(/^(\p{Emoji})/u);
            return match ? match[1] : '📍';
        };

        const newMarkers = filteredPlaces.map(place => {
            const emoji = getEmoji(place.tag);
            const marker = new window.google.maps.Marker({
                position: { lat: place.lat, lng: place.lng },
                map,
                title: place.name,
                label: {
                    text: emoji,
                    fontSize: '20px'
                },
                icon: {
                    path: window.google.maps.SymbolPath.CIRCLE,
                    fillColor: '#ffffff',
                    fillOpacity: 1,
                    strokeWeight: 2,
                    strokeColor: '#3b82f6',
                    scale: 18
                }
            });
            marker.addListener('click', () => {
                setSelectedPlace(place);
                map.panTo({ lat: place.lat, lng: place.lng });
            });
            return marker;
        });
        setMarkers(newMarkers);
    }, [filteredPlaces, map]);

    // 비밀번호 확인
    const handleAuth = () => {
        if (dbPassword === "" || inputPassword === dbPassword) {
            setIsAuthorized(true);
            setAuthError(null);
        } else {
            setAuthError("비밀번호가 올바르지 않습니다.");
        }
    };

    // 비밀번호 변경
    const handleUpdatePassword = async () => {
        if (!user) return;
        try {
            const configRef = doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'config', 'security');
            await setDoc(configRef, { password: newPassword }, { merge: true });
            setDbPassword(newPassword);
            setShowSettings(false);
            setNewPassword('');
            alert(newPassword ? "비밀번호가 설정되었습니다." : "비밀번호가 해제되었습니다.");
        } catch (e) {
            alert('비밀번호 변경 실패: ' + e.message);
        }
    };

    // 장소 저장
    const handleSave = async () => {
        if (!newPlace.name || !user) return;
        setSaving(true);
        try {
            await addDoc(collection(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places'), {
                ...newPlace,
                createdAt: new Date().toISOString(),
                createdBy: user.uid
            });
            setShowAddModal(false);
        } catch (e) {
            console.error('Save error:', e);
            alert('저장 실패: ' + e.message);
        }
        setSaving(false);
    };

    // 장소 삭제
    const handleDelete = async (id) => {
        const deletePassword = prompt('삭제하려면 비밀번호를 입력하세요:');
        if (deletePassword === null) return; // 취소 시
        if (deletePassword !== 'qwer') {
            alert('비밀번호가 올바르지 않습니다.');
            return;
        }
        try {
            await deleteDoc(doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places', id));
            setSelectedPlace(null);
            alert('삭제되었습니다.');
        } catch (e) {
            console.error('Delete error:', e);
            alert('삭제 실패: ' + e.message);
        }
    };

    // 수정 시작 (비밀번호 확인)
    const handleEdit = (place) => {
        const editPassword = prompt('수정하려면 비밀번호를 입력하세요:');
        if (editPassword === null) return;
        if (editPassword !== 'qwer') {
            alert('비밀번호가 올바르지 않습니다.');
            return;
        }
        setEditPlace({ ...place });
        setShowEditModal(true);
    };

    // 수정 저장
    const handleEditSave = async () => {
        if (!editPlace || !user) return;
        setSaving(true);
        try {
            const placeRef = doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places', editPlace.id);
            await setDoc(placeRef, {
                name: editPlace.name,
                prefecture: editPlace.prefecture,
                lat: editPlace.lat,
                lng: editPlace.lng,
                placeId: editPlace.placeId || '',
                tag: editPlace.tag,
                memo: editPlace.memo,
                createdAt: editPlace.createdAt,
                createdBy: editPlace.createdBy,
                updatedAt: new Date().toISOString()
            });
            setShowEditModal(false);
            setSelectedPlace(null);
            alert('수정되었습니다.');
        } catch (e) {
            console.error('Edit error:', e);
            alert('수정 실패: ' + e.message);
        }
        setSaving(false);
    };

    // 장소 상세 정보 가져오기
    const fetchPlaceDetails = useCallback((place) => {
        if (!map || !place.placeId) {
            setPlaceDetails(null);
            return;
        }
        setLoadingDetails(true);
        const service = new window.google.maps.places.PlacesService(map);
        service.getDetails({
            placeId: place.placeId,
            fields: ['name', 'rating', 'user_ratings_total', 'photos', 'reviews', 'opening_hours', 'formatted_address', 'formatted_phone_number', 'website', 'price_level']
        }, (result, status) => {
            if (status === window.google.maps.places.PlacesServiceStatus.OK) {
                setPlaceDetails(result);
            } else {
                setPlaceDetails(null);
            }
            setLoadingDetails(false);
        });
    }, [map]);

    // 장소 선택 시 상세 정보 가져오기
    useEffect(() => {
        if (selectedPlace) {
            fetchPlaceDetails(selectedPlace);
        } else {
            setPlaceDetails(null);
        }
    }, [selectedPlace, fetchPlaceDetails]);

    // 보안 로딩 중
    if (loadingSecurity && user) {
        return (
            <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1e293b' }}>
                <Loader2 size={40} color="#3b82f6" style={{ animation: 'spin 1s linear infinite' }} />
            </div>
        );
    }

    // 잠금 화면
    if (!isAuthorized && dbPassword) {
        return (
            <div style={{
                height: '100vh',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                fontFamily: "'Noto Sans KR', sans-serif"
            }}>
                <div style={{
                    background: 'rgba(255,255,255,0.05)',
                    backdropFilter: 'blur(20px)',
                    padding: 48,
                    borderRadius: 32,
                    textAlign: 'center',
                    border: '1px solid rgba(255,255,255,0.1)',
                    width: 360
                }}>
                    <div style={{
                        width: 64,
                        height: 64,
                        background: '#3b82f6',
                        borderRadius: 16,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        margin: '0 auto 24px'
                    }}>
                        <Lock size={32} color="#fff" />
                    </div>
                    <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 900, marginBottom: 8 }}>🗾 소여맵</h1>
                    <p style={{ color: '#94a3b8', fontSize: 13, marginBottom: 32 }}>비밀번호를 입력하세요</p>
                    <input
                        type="password"
                        placeholder="비밀번호"
                        value={inputPassword}
                        onChange={(e) => setInputPassword(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuth()}
                        style={{
                            width: '100%',
                            padding: 16,
                            background: 'rgba(255,255,255,0.1)',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: 12,
                            color: '#fff',
                            fontSize: 16,
                            textAlign: 'center',
                            outline: 'none',
                            marginBottom: 16
                        }}
                    />
                    {authError && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 16 }}>{authError}</p>}
                    <button
                        onClick={handleAuth}
                        style={{
                            width: '100%',
                            padding: 16,
                            background: '#3b82f6',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 12,
                            fontSize: 16,
                            fontWeight: 700,
                            cursor: 'pointer'
                        }}
                    >
                        입장하기
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div style={{ display: 'flex', height: '100vh', fontFamily: "'Noto Sans KR', sans-serif" }}>
            {/* 사이드바 */}
            <aside style={{ width: 360, display: 'flex', flexDirection: 'column', borderRight: '1px solid #e2e8f0', background: '#fff' }}>
                {/* 헤더 */}
                <div style={{ padding: 20, background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                        <h1 style={{ fontSize: 24, fontWeight: 900, margin: 0 }}>🗾 소여맵</h1>
                        <p style={{ fontSize: 12, opacity: 0.8, marginTop: 4 }}>일본 맛집 공유 지도</p>
                    </div>
                    <button
                        onClick={() => {
                            const adminPw = prompt('관리자 비밀번호를 입력하세요:');
                            if (adminPw === 'qwer') {
                                setShowSettings(true);
                            } else if (adminPw !== null) {
                                alert('비밀번호가 올바르지 않습니다.');
                            }
                        }}
                        style={{ background: 'rgba(255,255,255,0.2)', border: 'none', borderRadius: 8, padding: 8, cursor: 'pointer' }}
                    >
                        <Settings size={20} color="#fff" />
                    </button>
                </div>

                {/* 검색 */}
                <div style={{ padding: 16, borderBottom: '1px solid #e2e8f0' }}>
                    <div style={{ position: 'relative', marginBottom: 12 }}>
                        <Search size={18} style={{ position: 'absolute', left: 12, top: 11, color: '#94a3b8' }} />
                        <input
                            id="place-search"
                            placeholder="일본 장소 검색 (추가)"
                            style={{
                                width: '100%',
                                padding: '10px 12px 10px 40px',
                                border: '2px solid #e2e8f0',
                                borderRadius: 10,
                                fontSize: 14,
                                outline: 'none',
                                transition: 'border-color 0.2s'
                            }}
                            onFocus={(e) => e.target.style.borderColor = '#3b82f6'}
                            onBlur={(e) => e.target.style.borderColor = '#e2e8f0'}
                        />
                    </div>

                    {/* 메모 검색 */}
                    <div style={{ position: 'relative', marginBottom: 12 }}>
                        <input
                            placeholder="메모/상호 검색"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                border: '2px solid #e2e8f0',
                                borderRadius: 10,
                                fontSize: 14,
                                outline: 'none'
                            }}
                        />
                    </div>

                    {/* 도도부현 필터 */}
                    <div style={{ position: 'relative', marginBottom: 12 }}>
                        <select
                            value={filterPref}
                            onChange={(e) => setFilterPref(e.target.value)}
                            style={{
                                width: '100%',
                                padding: '10px 12px',
                                border: '2px solid #e2e8f0',
                                borderRadius: 10,
                                fontSize: 14,
                                appearance: 'none',
                                background: '#fff',
                                cursor: 'pointer'
                            }}
                        >
                            {PREFECTURES.map(p => <option key={p} value={p}>{p}</option>)}
                        </select>
                        <ChevronDown size={18} style={{ position: 'absolute', right: 12, top: 12, color: '#94a3b8', pointerEvents: 'none' }} />
                    </div>

                    {/* 태그 필터 */}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <button
                            onClick={() => setFilterTag(null)}
                            style={{
                                padding: '6px 12px',
                                borderRadius: 20,
                                border: 'none',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                                background: !filterTag ? '#1e3a8a' : '#f1f5f9',
                                color: !filterTag ? '#fff' : '#64748b'
                            }}
                        >
                            전체({places.length})
                        </button>
                        {TAGS.map(tag => (
                            <button
                                key={tag}
                                onClick={() => setFilterTag(tag)}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: 20,
                                    border: 'none',
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    background: filterTag === tag ? '#3b82f6' : '#f1f5f9',
                                    color: filterTag === tag ? '#fff' : '#64748b'
                                }}
                            >
                                {tag}({tagCounts[tag] || 0})
                            </button>
                        ))}
                    </div>
                </div>

                {/* 장소 목록 */}
                <div style={{ flex: 1, overflow: 'auto', padding: 12 }}>
                    {loading ? (
                        <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
                            <Loader2 size={32} style={{ animation: 'spin 1s linear infinite' }} />
                            <p style={{ marginTop: 12, fontSize: 14 }}>로딩 중...</p>
                        </div>
                    ) : filteredPlaces.length === 0 ? (
                        <div style={{ textAlign: 'center', padding: 40, color: '#94a3b8' }}>
                            <MapPin size={40} style={{ opacity: 0.3 }} />
                            <p style={{ marginTop: 12, fontSize: 14 }}>등록된 장소가 없습니다</p>
                        </div>
                    ) : (
                        filteredPlaces.map(place => (
                            <div
                                key={place.id}
                                onClick={() => {
                                    setSelectedPlace(place);
                                    map?.panTo({ lat: place.lat, lng: place.lng });
                                    map?.setZoom(15);
                                }}
                                style={{
                                    padding: 14,
                                    marginBottom: 8,
                                    borderRadius: 12,
                                    border: selectedPlace?.id === place.id ? '2px solid #3b82f6' : '1px solid #e2e8f0',
                                    background: selectedPlace?.id === place.id ? '#eff6ff' : '#fff',
                                    cursor: 'pointer',
                                    transition: 'all 0.2s'
                                }}
                            >
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                    <div>
                                        <span style={{
                                            fontSize: 10,
                                            background: '#dbeafe',
                                            color: '#1e40af',
                                            padding: '2px 8px',
                                            borderRadius: 10,
                                            fontWeight: 600
                                        }}>
                                            {place.tag}
                                        </span>
                                        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '6px 0 4px' }}>{place.name}</h3>
                                        <p style={{ fontSize: 12, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <MapPin size={12} /> {place.prefecture}
                                        </p>
                                    </div>
                                </div>
                                {place.memo && (
                                    <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 8, fontStyle: 'italic' }}>
                                        "{place.memo}"
                                    </p>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </aside>

            {/* 지도 */}
            <main style={{ flex: 1, position: 'relative' }}>
                <div ref={mapRef} style={{ width: '100%', height: '100%' }} />

                {/* 선택된 장소 카드 */}
                {selectedPlace && (
                    <div style={{
                        position: 'absolute',
                        bottom: 20,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        background: '#fff',
                        borderRadius: 20,
                        padding: 24,
                        width: 420,
                        maxHeight: '70vh',
                        overflow: 'auto',
                        boxShadow: '0 10px 40px rgba(0,0,0,0.15)'
                    }}>
                        <button
                            onClick={() => setSelectedPlace(null)}
                            style={{
                                position: 'absolute',
                                top: 12,
                                right: 12,
                                background: '#f1f5f9',
                                border: 'none',
                                borderRadius: '50%',
                                width: 32,
                                height: 32,
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                zIndex: 10
                            }}
                        >
                            <X size={18} />
                        </button>

                        {/* 사진 슬라이더 */}
                        {placeDetails?.photos && placeDetails.photos.length > 0 && (
                            <div style={{
                                display: 'flex',
                                gap: 8,
                                overflowX: 'auto',
                                marginBottom: 16,
                                paddingBottom: 8
                            }}>
                                {placeDetails.photos.slice(0, 5).map((photo, idx) => (
                                    <img
                                        key={idx}
                                        src={photo.getUrl({ maxWidth: 200, maxHeight: 150 })}
                                        alt={`${selectedPlace.name} ${idx + 1}`}
                                        style={{
                                            width: 150,
                                            height: 100,
                                            objectFit: 'cover',
                                            borderRadius: 12,
                                            flexShrink: 0
                                        }}
                                    />
                                ))}
                            </div>
                        )}

                        <span style={{
                            fontSize: 11,
                            background: '#3b82f6',
                            color: '#fff',
                            padding: '4px 12px',
                            borderRadius: 12,
                            fontWeight: 600
                        }}>
                            {selectedPlace.tag}
                        </span>
                        <h2 style={{ fontSize: 22, fontWeight: 800, margin: '12px 0 8px' }}>{selectedPlace.name}</h2>

                        {/* 평점 & 리뷰 수 */}
                        {placeDetails?.rating && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                <span style={{ fontSize: 18, fontWeight: 700, color: '#f59e0b' }}>★ {placeDetails.rating.toFixed(1)}</span>
                                <span style={{ fontSize: 13, color: '#64748b' }}>({placeDetails.user_ratings_total?.toLocaleString()}개 리뷰)</span>
                                {placeDetails.price_level && (
                                    <span style={{ fontSize: 13, color: '#10b981', fontWeight: 600 }}>
                                        {'¥'.repeat(placeDetails.price_level)}
                                    </span>
                                )}
                            </div>
                        )}

                        <p style={{ fontSize: 14, color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
                            <MapPin size={16} /> {selectedPlace.prefecture}
                        </p>

                        {/* 영업시간 */}
                        {placeDetails?.opening_hours?.weekday_text && (
                            <details style={{ marginTop: 12 }}>
                                <summary style={{ fontSize: 13, color: placeDetails.opening_hours.isOpen?.() ? '#10b981' : '#ef4444', cursor: 'pointer', fontWeight: 600 }}>
                                    {placeDetails.opening_hours.isOpen?.() ? '🟢 영업 중' : '🔴 영업 종료'} - 영업시간 보기
                                </summary>
                                <div style={{ fontSize: 12, color: '#64748b', marginTop: 8, paddingLeft: 8 }}>
                                    {placeDetails.opening_hours.weekday_text.map((day, i) => (
                                        <p key={i} style={{ margin: '2px 0' }}>{day}</p>
                                    ))}
                                </div>
                            </details>
                        )}

                        {selectedPlace.memo && (
                            <div style={{
                                marginTop: 12,
                                padding: 12,
                                background: '#f8fafc',
                                borderRadius: 12,
                                fontSize: 14,
                                color: '#475569'
                            }}>
                                💬 "{selectedPlace.memo}"
                            </div>
                        )}

                        {/* 리뷰 */}
                        {placeDetails?.reviews && placeDetails.reviews.length > 0 && (
                            <div style={{ marginTop: 16 }}>
                                <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 10, color: '#334155' }}>📝 최근 리뷰</h4>
                                <div style={{ maxHeight: 150, overflow: 'auto' }}>
                                    {placeDetails.reviews.slice(0, 3).map((review, idx) => (
                                        <div key={idx} style={{
                                            padding: 10,
                                            background: '#f8fafc',
                                            borderRadius: 10,
                                            marginBottom: 8,
                                            fontSize: 12
                                        }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                                <span style={{ fontWeight: 600, color: '#334155' }}>{review.author_name}</span>
                                                <span style={{ color: '#f59e0b' }}>{'★'.repeat(review.rating)}</span>
                                            </div>
                                            <p style={{ color: '#64748b', margin: 0, lineHeight: 1.4 }}>
                                                {review.text?.slice(0, 150)}{review.text?.length > 150 ? '...' : ''}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}

                        {loadingDetails && (
                            <div style={{ textAlign: 'center', padding: 20, color: '#94a3b8' }}>
                                <Loader2 size={24} style={{ animation: 'spin 1s linear infinite' }} />
                                <p style={{ fontSize: 12, marginTop: 8 }}>상세 정보 로딩 중...</p>
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                            <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedPlace.name)}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                    flex: 1,
                                    padding: '12px 0',
                                    background: '#1e3a8a',
                                    color: '#fff',
                                    textAlign: 'center',
                                    borderRadius: 12,
                                    textDecoration: 'none',
                                    fontSize: 14,
                                    fontWeight: 600
                                }}
                            >
                                Google Maps에서 보기
                            </a>
                            <button
                                onClick={() => handleDelete(selectedPlace.id)}
                                style={{
                                    padding: '12px 16px',
                                    background: '#fee2e2',
                                    color: '#dc2626',
                                    border: 'none',
                                    borderRadius: 12,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                            >
                                <Trash2 size={18} />
                            </button>
                            <button
                                onClick={() => handleEdit(selectedPlace)}
                                style={{
                                    padding: '12px 16px',
                                    background: '#fef3c7',
                                    color: '#d97706',
                                    border: 'none',
                                    borderRadius: 12,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}
                            >
                                ✏️
                            </button>
                        </div>
                    </div>
                )}
            </main>

            {/* 장소 추가 모달 */}
            {showAddModal && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 1000
                }}>
                    <div style={{
                        background: '#fff',
                        borderRadius: 24,
                        padding: 32,
                        width: 400,
                        maxHeight: '90vh',
                        overflow: 'auto'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                            <h2 style={{ fontSize: 20, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Plus size={22} /> 장소 추가
                            </h2>
                            <button
                                onClick={() => setShowAddModal(false)}
                                style={{ background: 'none', border: 'none', cursor: 'pointer' }}
                            >
                                <X size={24} color="#94a3b8" />
                            </button>
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>상호</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600 }}>
                                {newPlace.name}
                            </div>
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>도도부현</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: '#3b82f6' }}>
                                📍 {newPlace.prefecture}
                            </div>
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 8 }}>태그</label>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                                {TAGS.map(tag => (
                                    <button
                                        key={tag}
                                        onClick={() => setNewPlace({ ...newPlace, tag })}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: 10,
                                            border: newPlace.tag === tag ? '2px solid #3b82f6' : '2px solid #e2e8f0',
                                            background: newPlace.tag === tag ? '#eff6ff' : '#fff',
                                            fontSize: 13,
                                            fontWeight: 600,
                                            cursor: 'pointer'
                                        }}
                                    >
                                        {tag}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div style={{ marginBottom: 24 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>메모</label>
                            <textarea
                                value={newPlace.memo}
                                onChange={(e) => setNewPlace({ ...newPlace, memo: e.target.value })}
                                placeholder="추천 이유, 메뉴 등..."
                                rows={3}
                                style={{
                                    width: '100%',
                                    padding: 14,
                                    border: '2px solid #e2e8f0',
                                    borderRadius: 12,
                                    fontSize: 14,
                                    resize: 'none',
                                    outline: 'none'
                                }}
                            />
                        </div>

                        <button
                            onClick={handleSave}
                            disabled={saving}
                            style={{
                                width: '100%',
                                padding: 16,
                                background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
                                color: '#fff',
                                border: 'none',
                                borderRadius: 14,
                                fontSize: 16,
                                fontWeight: 700,
                                cursor: saving ? 'not-allowed' : 'pointer',
                                opacity: saving ? 0.7 : 1
                            }}
                        >
                            {saving ? '저장 중...' : '저장하기'}
                        </button>
                    </div>
                </div>
            )}

            {/* 설정 모달 */}
            {showSettings && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 1000
                }}>
                    <div style={{
                        background: '#fff',
                        borderRadius: 24,
                        padding: 32,
                        width: 360
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                            <h2 style={{ fontSize: 20, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Lock size={22} /> 비밀번호 설정
                            </h2>
                            <button onClick={() => setShowSettings(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                                <X size={24} color="#94a3b8" />
                            </button>
                        </div>

                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>현재 비밀번호</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: dbPassword ? '#1e3a8a' : '#94a3b8' }}>
                                {dbPassword || '설정 안됨'}
                            </div>
                        </div>

                        <div style={{ marginBottom: 24 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>새 비밀번호</label>
                            <input
                                type="text"
                                value={newPassword}
                                onChange={(e) => setNewPassword(e.target.value)}
                                placeholder="비워두면 비밀번호 해제"
                                style={{
                                    width: '100%',
                                    padding: 14,
                                    border: '2px solid #e2e8f0',
                                    borderRadius: 12,
                                    fontSize: 14,
                                    outline: 'none'
                                }}
                            />
                        </div>

                        <button
                            onClick={handleUpdatePassword}
                            style={{
                                width: '100%',
                                padding: 16,
                                background: '#1e3a8a',
                                color: '#fff',
                                border: 'none',
                                borderRadius: 12,
                                fontSize: 16,
                                fontWeight: 700,
                                cursor: 'pointer'
                            }}
                        >
                            저장
                        </button>
                    </div>
                </div>
            )}

            {/* 수정 모달 */}
            {showEditModal && editPlace && (
                <div style={{
                    position: 'fixed',
                    inset: 0,
                    background: 'rgba(0,0,0,0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    zIndex: 1000
                }}>
                    <div style={{
                        background: '#fff',
                        borderRadius: 24,
                        padding: 32,
                        width: 400,
                        maxHeight: '80vh',
                        overflow: 'auto'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
                            <h2 style={{ fontSize: 20, fontWeight: 800 }}>✏️ 장소 수정</h2>
                            <button onClick={() => setShowEditModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                                <X size={24} color="#94a3b8" />
                            </button>
                        </div>

                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>장소 이름</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: '#1e3a8a' }}>
                                {editPlace.name}
                            </div>
                        </div>

                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>도도부현</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, color: '#64748b' }}>
                                {editPlace.prefecture}
                            </div>
                        </div>

                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 8 }}>태그</label>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                {TAGS.map(tag => (
                                    <button
                                        key={tag}
                                        type="button"
                                        onClick={() => setEditPlace({ ...editPlace, tag })}
                                        style={{
                                            padding: '8px 14px',
                                            borderRadius: 20,
                                            border: 'none',
                                            fontSize: 13,
                                            fontWeight: 600,
                                            cursor: 'pointer',
                                            background: editPlace.tag === tag ? '#3b82f6' : '#f1f5f9',
                                            color: editPlace.tag === tag ? '#fff' : '#64748b'
                                        }}
                                    >
                                        {tag}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div style={{ marginBottom: 24 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>메모</label>
                            <textarea
                                value={editPlace.memo || ''}
                                onChange={(e) => setEditPlace({ ...editPlace, memo: e.target.value })}
                                placeholder="메모를 입력하세요"
                                rows={3}
                                style={{
                                    width: '100%',
                                    padding: 14,
                                    border: '2px solid #e2e8f0',
                                    borderRadius: 14,
                                    fontSize: 14,
                                    resize: 'none',
                                    boxSizing: 'border-box'
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', gap: 10 }}>
                            <button
                                onClick={() => setShowEditModal(false)}
                                style={{
                                    flex: 1,
                                    padding: 14,
                                    background: '#f1f5f9',
                                    color: '#64748b',
                                    border: 'none',
                                    borderRadius: 14,
                                    fontSize: 14,
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                }}
                            >
                                취소
                            </button>
                            <button
                                onClick={handleEditSave}
                                disabled={saving}
                                style={{
                                    flex: 1,
                                    padding: 14,
                                    background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
                                    color: '#fff',
                                    border: 'none',
                                    borderRadius: 14,
                                    fontSize: 14,
                                    fontWeight: 600,
                                    cursor: saving ? 'not-allowed' : 'pointer',
                                    opacity: saving ? 0.7 : 1
                                }}
                            >
                                {saving ? '저장 중...' : '수정 완료'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <style>{`
                @keyframes spin {
                    from { transform: rotate(0deg); }
                    to { transform: rotate(360deg); }
                }
            `}</style>
        </div>
    );
}
