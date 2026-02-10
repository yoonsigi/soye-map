import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, addDoc, onSnapshot, deleteDoc, doc, setDoc } from 'firebase/firestore';
import { Search, MapPin, X, ChevronDown, Trash2, Plus, Loader2, Lock, Settings, GripHorizontal } from 'lucide-react';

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
const TAGS = ["🍣 스시/회", "🍜 면류", "🥩 야키니쿠", "🍢 야키토리", "🍚 밥류", "🍱 지역음식", "🏮 이자카야", "🍺 술집/펍", "☕ 카페/디저트", "🗼 명소", "🏨 숙소", "✨ 기타"];

const extractPrefecture = (address) => {
    if (!address) return "기타";
    for (const [eng, kor] of Object.entries(PREF_MAP)) {
        if (address.toLowerCase().includes(eng.toLowerCase())) return kor;
    }
    return "기타";
};

// 바텀시트 높이 상수
const SHEET_PEEK = 80;    // 최소화 상태
const SHEET_HALF = 50;    // 50% 상태
const SHEET_FULL = 90;    // 풀 상태

export default function App() {
    const [user, setUser] = useState(null);
    const [places, setPlaces] = useState([]);
    const [loading, setLoading] = useState(true);

    const [isAuthorized, setIsAuthorized] = useState(false);
    const [dbPassword, setDbPassword] = useState(null);
    const [loadingSecurity, setLoadingSecurity] = useState(true);
    const [inputPassword, setInputPassword] = useState('');
    const [authError, setAuthError] = useState(null);
    const [showSettings, setShowSettings] = useState(false);
    const [newPassword, setNewPassword] = useState('');

    const [searchText, setSearchText] = useState('');
    const [filterPref, setFilterPref] = useState('전체');
    const [filterTag, setFilterTag] = useState(null);

    const [isAddMode, setIsAddMode] = useState(false);
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [isPrefListOpen, setIsPrefListOpen] = useState(false);

    const mapRef = useRef(null);
    const [map, setMap] = useState(null);
    const [markers, setMarkers] = useState([]);
    const placesRef = useRef([]);

    const [showAddModal, setShowAddModal] = useState(false);
    const [newPlace, setNewPlace] = useState({ name: '', prefecture: '', lat: 0, lng: 0, tag: '✨ 기타', memo: '' });
    const [saving, setSaving] = useState(false);

    const [selectedPlace, setSelectedPlace] = useState(null);
    const [placeDetails, setPlaceDetails] = useState(null);
    const [loadingDetails, setLoadingDetails] = useState(false);

    const [showEditModal, setShowEditModal] = useState(false);
    const [editPlace, setEditPlace] = useState(null);

    // 바텀시트 상태
    const [sheetHeight, setSheetHeight] = useState(SHEET_PEEK);
    const [isDragging, setIsDragging] = useState(false);
    const dragStartY = useRef(0);
    const dragStartHeight = useRef(0);

    // Firebase 인증
    useEffect(() => {
        signInAnonymously(auth).catch(console.error);
        return onAuthStateChanged(auth, setUser);
    }, []);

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
                zoomControl: false,
                styles: [{ featureType: "poi", elementType: "labels", stylers: [{ visibility: "off" }] }]
            });
            setMap(newMap);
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

    // Google Places Autocomplete - isAddMode가 열릴 때 초기화
    useEffect(() => {
        if (!isAddMode || !map) return;
        // DOM이 렌더링될 때까지 약간 대기
        const timer = setTimeout(() => {
            const input = document.getElementById('place-search-google');
            if (!input) return;
            const autocomplete = new window.google.maps.places.Autocomplete(input, {
                componentRestrictions: { country: 'jp' }
            });
            autocomplete.bindTo('bounds', map);
            autocomplete.addListener('place_changed', () => {
                const place = autocomplete.getPlace();
                if (!place.geometry) return;
                const existing = placesRef.current.find(p => p.placeId === place.place_id || p.name === place.name);
                if (existing) {
                    alert(`⚠️ 이미 등록된 장소입니다!\n\n이름: ${existing.name}\n태그: ${existing.tag}\n메모: ${existing.memo || '없음'}`);
                }
                const pref = extractPrefecture(place.formatted_address);
                setNewPlace({
                    name: place.name || '', prefecture: pref,
                    lat: place.geometry.location.lat(), lng: place.geometry.location.lng(),
                    placeId: place.place_id || '', tag: '✨ 기타', memo: ''
                });
                setShowAddModal(true);
                setIsAddMode(false);
                map.panTo(place.geometry.location);
                map.setZoom(15);
                input.value = '';
            });
        }, 100);
        return () => clearTimeout(timer);
    }, [isAddMode, map]);

    const filteredPlaces = useMemo(() => {
        const searchLower = searchText.toLowerCase();
        return places.filter(p => {
            const matchSearch = !searchText ||
                p.name?.toLowerCase().includes(searchLower) ||
                p.memo?.toLowerCase().includes(searchLower) ||
                p.prefecture?.toLowerCase().includes(searchLower) ||
                p.tag?.toLowerCase().includes(searchLower);
            const matchPref = filterPref === '전체' || p.prefecture === filterPref;
            const matchTag = !filterTag || (p.tag || '✨ 기타') === filterTag;
            return matchSearch && matchPref && matchTag;
        }).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    }, [places, searchText, filterPref, filterTag]);

    const tagCounts = useMemo(() => {
        const counts = {};
        places.forEach(p => { const t = p.tag || '✨ 기타'; counts[t] = (counts[t] || 0) + 1; });
        return counts;
    }, [places]);

    const prefCounts = useMemo(() => {
        const counts = {};
        places.forEach(p => { if (p.prefecture) counts[p.prefecture] = (counts[p.prefecture] || 0) + 1; });
        return counts;
    }, [places]);

    // 마커 업데이트
    useEffect(() => {
        if (!map) return;
        markers.forEach(m => m.setMap(null));
        const getEmoji = (tag) => { if (!tag) return '📍'; const match = tag.match(/^(\p{Emoji})/u); return match ? match[1] : '📍'; };
        const newMarkers = filteredPlaces.map(place => {
            const emoji = getEmoji(place.tag);
            const marker = new window.google.maps.Marker({
                position: { lat: place.lat, lng: place.lng }, map, title: place.name,
                label: { text: emoji, fontSize: '20px' },
                icon: { path: window.google.maps.SymbolPath.CIRCLE, fillColor: '#ffffff', fillOpacity: 1, strokeWeight: 2, strokeColor: '#3b82f6', scale: 18 }
            });
            marker.addListener('click', () => {
                setSelectedPlace(place);
                setSheetHeight(SHEET_PEEK);
                map.panTo({ lat: place.lat, lng: place.lng });
            });
            return marker;
        });
        setMarkers(newMarkers);
    }, [filteredPlaces, map]);

    const handleAuth = () => {
        if (inputPassword === "34" || dbPassword === "" || inputPassword === dbPassword) { setIsAuthorized(true); setAuthError(null); }
        else { setAuthError("비밀번호가 올바르지 않습니다."); }
    };

    const handleUpdatePassword = async () => {
        if (!user) return;
        try {
            const configRef = doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'config', 'security');
            await setDoc(configRef, { password: newPassword }, { merge: true });
            setDbPassword(newPassword); setShowSettings(false); setNewPassword('');
            alert(newPassword ? "비밀번호가 설정되었습니다." : "비밀번호가 해제되었습니다.");
        } catch (e) { alert('비밀번호 변경 실패: ' + e.message); }
    };

    const handleSave = async () => {
        if (!newPlace.name || !user) return;
        setSaving(true);
        try {
            await addDoc(collection(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places'), {
                ...newPlace, createdAt: new Date().toISOString(), createdBy: user.uid
            });
            setShowAddModal(false);
        } catch (e) { alert('저장 실패: ' + e.message); }
        setSaving(false);
    };

    const handleDelete = async (id) => {
        const deletePassword = prompt('삭제하려면 비밀번호를 입력하세요:');
        if (deletePassword === null) return;
        if (deletePassword !== 'qwer') { alert('비밀번호가 올바르지 않습니다.'); return; }
        try {
            await deleteDoc(doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places', id));
            setSelectedPlace(null);
        } catch (e) { alert('삭제 실패: ' + e.message); }
    };

    const handleEdit = (place) => {
        const editPassword = prompt('수정하려면 비밀번호를 입력하세요:');
        if (editPassword === null) return;
        if (editPassword !== 'qwer') { alert('비밀번호가 올바르지 않습니다.'); return; }
        setEditPlace({ ...place }); setShowEditModal(true);
    };

    const handleEditSave = async () => {
        if (!editPlace || !user) return;
        setSaving(true);
        try {
            const placeRef = doc(db, 'artifacts', 'soye-map-app', 'public', 'data', 'places', editPlace.id);
            await setDoc(placeRef, {
                name: editPlace.name, prefecture: editPlace.prefecture,
                lat: editPlace.lat, lng: editPlace.lng, placeId: editPlace.placeId || '',
                tag: editPlace.tag, memo: editPlace.memo,
                createdAt: editPlace.createdAt, createdBy: editPlace.createdBy,
                updatedAt: new Date().toISOString()
            });
            setShowEditModal(false); setSelectedPlace(null);
        } catch (e) { alert('수정 실패: ' + e.message); }
        setSaving(false);
    };

    const fetchPlaceDetails = useCallback((place) => {
        if (!map || !place.placeId) { setPlaceDetails(null); return; }
        setLoadingDetails(true);
        const service = new window.google.maps.places.PlacesService(map);
        service.getDetails({
            placeId: place.placeId,
            fields: ['name', 'rating', 'user_ratings_total', 'photos', 'reviews', 'opening_hours', 'formatted_address', 'formatted_phone_number', 'website', 'price_level']
        }, (result, status) => {
            if (status === window.google.maps.places.PlacesServiceStatus.OK) setPlaceDetails(result);
            else setPlaceDetails(null);
            setLoadingDetails(false);
        });
    }, [map]);

    useEffect(() => {
        if (selectedPlace) fetchPlaceDetails(selectedPlace);
        else setPlaceDetails(null);
    }, [selectedPlace, fetchPlaceDetails]);

    // 바텀시트 드래그 핸들러
    const handleDragStart = (e) => {
        setIsDragging(true);
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        dragStartY.current = clientY;
        dragStartHeight.current = sheetHeight;
    };

    const handleDragMove = useCallback((e) => {
        if (!isDragging) return;
        const clientY = e.touches ? e.touches[0].clientY : e.clientY;
        const diff = dragStartY.current - clientY;
        const vh = window.innerHeight;
        const diffPercent = (diff / vh) * 100;
        const newHeight = Math.max(SHEET_PEEK / vh * 100, Math.min(SHEET_FULL, dragStartHeight.current + diffPercent));
        setSheetHeight(newHeight);
    }, [isDragging]);

    const handleDragEnd = useCallback(() => {
        if (!isDragging) return;
        setIsDragging(false);
        // 스냅
        if (sheetHeight < 25) setSheetHeight(SHEET_PEEK);
        else if (sheetHeight < 70) setSheetHeight(SHEET_HALF);
        else setSheetHeight(SHEET_FULL);
    }, [isDragging, sheetHeight]);

    useEffect(() => {
        if (isDragging) {
            window.addEventListener('touchmove', handleDragMove, { passive: false });
            window.addEventListener('touchend', handleDragEnd);
            window.addEventListener('mousemove', handleDragMove);
            window.addEventListener('mouseup', handleDragEnd);
        }
        return () => {
            window.removeEventListener('touchmove', handleDragMove);
            window.removeEventListener('touchend', handleDragEnd);
            window.removeEventListener('mousemove', handleDragMove);
            window.removeEventListener('mouseup', handleDragEnd);
        };
    }, [isDragging, handleDragMove, handleDragEnd]);

    // 로딩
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
            <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', fontFamily: "'Noto Sans KR', sans-serif" }}>
                <div style={{ background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(20px)', padding: 40, borderRadius: 32, textAlign: 'center', border: '1px solid rgba(255,255,255,0.1)', width: '90%', maxWidth: 360 }}>
                    <div style={{ width: 64, height: 64, background: '#3b82f6', borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 24px' }}>
                        <Lock size={32} color="#fff" />
                    </div>
                    <h1 style={{ color: '#fff', fontSize: 28, fontWeight: 900, marginBottom: 8 }}>🗾 소여맵</h1>
                    <p style={{ color: '#94a3b8', fontSize: 13, marginBottom: 32 }}>비밀번호를 입력하세요</p>
                    <input type="password" placeholder="비밀번호" value={inputPassword}
                        onChange={(e) => setInputPassword(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleAuth()}
                        style={{ width: '100%', padding: 16, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)', borderRadius: 12, color: '#fff', fontSize: 16, textAlign: 'center', outline: 'none', marginBottom: 16 }}
                    />
                    {authError && <p style={{ color: '#ef4444', fontSize: 13, marginBottom: 16 }}>{authError}</p>}
                    <button onClick={handleAuth} style={{ width: '100%', padding: 16, background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
                        입장하기
                    </button>
                </div>
            </div>
        );
    }

    const sheetPixels = sheetHeight <= SHEET_PEEK ? SHEET_PEEK : `${sheetHeight}vh`;

    return (
        <div style={{ position: 'relative', width: '100vw', height: '100vh', overflow: 'hidden', fontFamily: "'Noto Sans KR', sans-serif" }}>
            {/* 풀스크린 지도 */}
            <div ref={mapRef} style={{ position: 'absolute', inset: 0 }} />

            {/* ===== 상단 검색바 오버레이 ===== */}
            <div className="safe-top" style={{
                position: 'fixed', top: 0, left: 0, right: 0, zIndex: 10,
                padding: '12px 12px 0',
                pointerEvents: 'none'
            }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center', pointerEvents: 'auto' }}>
                    {/* 검색창 */}
                    <div style={{
                        flex: 1, height: 48, background: '#fff', borderRadius: 24,
                        display: 'flex', alignItems: 'center', padding: '0 16px',
                        boxShadow: '0 2px 12px rgba(0,0,0,0.15)'
                    }}>
                        <Search size={18} color="#64748b" />
                        <input
                            placeholder="저장된 장소 검색"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            onFocus={() => { setIsSearchFocused(true); setSheetHeight(SHEET_PEEK); }}
                            style={{ flex: 1, border: 'none', background: 'transparent', fontSize: 15, marginLeft: 10, height: '100%', color: '#1e293b' }}
                        />
                        {searchText && (
                            <button onClick={() => setSearchText('')}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 4, display: 'flex' }}>
                                <X size={18} color="#94a3b8" />
                            </button>
                        )}
                    </div>

                    {/* + 추가 버튼 */}
                    <button onClick={() => setIsAddMode(true)}
                        style={{
                            width: 48, height: 48, background: '#3b82f6', border: 'none',
                            borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                            cursor: 'pointer', boxShadow: '0 2px 12px rgba(59,130,246,0.4)', flexShrink: 0
                        }}>
                        <Plus size={24} color="#fff" />
                    </button>
                </div>

                {/* 태그 필터 칩 (가로 스크롤) */}
                <div className="no-scrollbar" style={{
                    display: 'flex', gap: 8, overflowX: 'auto', padding: '10px 0 4px',
                    WebkitOverflowScrolling: 'touch', pointerEvents: 'auto'
                }}>
                    {/* 지역 필터 드롭다운 버튼 */}
                    <button onClick={() => setIsPrefListOpen(!isPrefListOpen)}
                        style={{
                            padding: '7px 14px', borderRadius: 20, border: 'none', flexShrink: 0,
                            background: filterPref !== '전체' ? '#3b82f6' : '#fff',
                            color: filterPref !== '전체' ? '#fff' : '#475569',
                            fontSize: 13, fontWeight: 600, cursor: 'pointer',
                            boxShadow: '0 1px 6px rgba(0,0,0,0.1)',
                            display: 'flex', alignItems: 'center', gap: 4
                        }}>
                        📍 {filterPref === '전체' ? '지역' : filterPref}
                        <ChevronDown size={14} style={{ transform: isPrefListOpen ? 'rotate(180deg)' : 'none', transition: '0.2s' }} />
                    </button>

                    <button
                        onClick={() => setFilterTag(null)}
                        style={{
                            padding: '7px 14px', borderRadius: 20, border: 'none', flexShrink: 0,
                            background: !filterTag ? '#3b82f6' : '#fff',
                            color: !filterTag ? '#fff' : '#475569',
                            fontSize: 13, fontWeight: 600, cursor: 'pointer',
                            boxShadow: '0 1px 6px rgba(0,0,0,0.1)',
                            whiteSpace: 'nowrap'
                        }}>
                        전체 {places.length}
                    </button>
                    {TAGS.map(tag => (
                        <button key={tag}
                            onClick={() => setFilterTag(tag === filterTag ? null : tag)}
                            style={{
                                padding: '7px 14px', borderRadius: 20, border: 'none', flexShrink: 0,
                                background: filterTag === tag ? '#3b82f6' : '#fff',
                                color: filterTag === tag ? '#fff' : '#475569',
                                fontSize: 13, fontWeight: 500, cursor: 'pointer',
                                boxShadow: '0 1px 6px rgba(0,0,0,0.1)',
                                whiteSpace: 'nowrap'
                            }}>
                            {tag} {tagCounts[tag] ? `${tagCounts[tag]}` : ''}
                        </button>
                    ))}
                </div>
            </div>

            {/* 지역 필터 드롭다운 */}
            {isPrefListOpen && (
                <div className="overlay-enter" style={{
                    position: 'fixed', top: 115, left: 12, right: 12, zIndex: 50,
                    background: '#fff', borderRadius: 16, padding: 16,
                    boxShadow: '0 4px 24px rgba(0,0,0,0.15)', maxHeight: 280, overflowY: 'auto'
                }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                        {PREFECTURES.map(pref => (
                            <button key={pref}
                                onClick={() => { setFilterPref(pref); setIsPrefListOpen(false); }}
                                style={{
                                    padding: '10px 4px', borderRadius: 10, border: 'none',
                                    background: filterPref === pref ? '#3b82f6' : '#f1f5f9',
                                    color: filterPref === pref ? '#fff' : '#475569',
                                    fontSize: 12, fontWeight: 500, cursor: 'pointer'
                                }}>
                                {pref}{pref !== '전체' && prefCounts[pref] ? ` (${prefCounts[pref]})` : ''}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* 검색 포커스 드롭다운 (저장된 장소 검색 결과) */}
            {isSearchFocused && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 40,
                    background: 'rgba(0,0,0,0.3)'
                }} onClick={() => setIsSearchFocused(false)}>
                    <div className="safe-top" style={{ padding: '72px 12px 0' }} onClick={e => e.stopPropagation()}>
                        <div style={{
                            background: '#fff', borderRadius: 16, padding: 16,
                            boxShadow: '0 4px 24px rgba(0,0,0,0.15)', maxHeight: '70vh', overflowY: 'auto'
                        }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                                <span style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>
                                    🔍 {searchText ? `검색 결과 (${filteredPlaces.length})` : `전체 (${filteredPlaces.length})`}
                                </span>
                                <button onClick={() => setIsSearchFocused(false)}
                                    style={{ border: 'none', background: '#f1f5f9', borderRadius: 8, padding: '4px 12px', cursor: 'pointer', fontSize: 12 }}>
                                    닫기
                                </button>
                            </div>
                            {filteredPlaces.slice(0, 10).map(place => (
                                <div key={place.id}
                                    onClick={() => {
                                        setSelectedPlace(place);
                                        setIsSearchFocused(false);
                                        map?.panTo({ lat: place.lat, lng: place.lng });
                                        map?.setZoom(15);
                                    }}
                                    style={{
                                        padding: 12, background: '#f8fafc', borderRadius: 12, marginBottom: 8,
                                        cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12
                                    }}>
                                    <div style={{
                                        width: 36, height: 36, background: '#eff6ff', borderRadius: 10,
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0
                                    }}>
                                        {place.tag?.match(/^(\p{Emoji})/u)?.[1] || '📍'}
                                    </div>
                                    <div>
                                        <div style={{ fontWeight: 600, fontSize: 14, color: '#1e293b' }}>{place.name}</div>
                                        <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{place.prefecture} · {place.tag}</div>
                                    </div>
                                </div>
                            ))}
                            {filteredPlaces.length === 0 && (
                                <div style={{ textAlign: 'center', padding: 24, color: '#94a3b8', fontSize: 14 }}>
                                    검색 결과가 없습니다
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* ===== 장소 추가 오버레이 (+ 버튼) ===== */}
            {isAddMode && (
                <div className="overlay-enter" style={{
                    position: 'fixed', inset: 0, zIndex: 100,
                    background: 'rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column'
                }}>
                    <div className="slide-up" style={{
                        background: '#fff', padding: '20px 16px', borderRadius: '0 0 24px 24px',
                        boxShadow: '0 4px 24px rgba(0,0,0,0.2)'
                    }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#1e293b' }}>📍 새 장소 추가</h3>
                            <button onClick={() => setIsAddMode(false)}
                                style={{ border: 'none', background: '#f1f5f9', borderRadius: 10, width: 36, height: 36, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                <X size={18} color="#64748b" />
                            </button>
                        </div>
                        <div style={{ position: 'relative' }}>
                            <Search size={18} style={{ position: 'absolute', left: 14, top: 14, color: '#3b82f6' }} />
                            <input
                                id="place-search-google"
                                placeholder="Google에서 장소 검색..."
                                autoFocus
                                style={{
                                    width: '100%', padding: '13px 16px 13px 44px',
                                    border: '2px solid #3b82f6', borderRadius: 14,
                                    fontSize: 15, background: '#eff6ff', color: '#1e293b'
                                }}
                            />
                        </div>
                        <p style={{ fontSize: 12, color: '#94a3b8', marginTop: 10, textAlign: 'center' }}>
                            Google 지도에서 장소를 검색하여 추가합니다
                        </p>
                    </div>
                </div>
            )}

            {/* ===== 선택된 장소 상세 카드 (바텀) ===== */}
            {selectedPlace && (
                <div className="slide-up" style={{
                    position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 30,
                    background: '#fff', borderRadius: '20px 20px 0 0',
                    padding: '20px 16px', paddingBottom: 'max(20px, env(safe-area-inset-bottom))',
                    maxHeight: '75vh', overflowY: 'auto',
                    boxShadow: '0 -4px 24px rgba(0,0,0,0.12)'
                }}>
                    <button onClick={() => setSelectedPlace(null)}
                        style={{
                            position: 'absolute', top: 12, right: 12,
                            background: '#f1f5f9', border: 'none', borderRadius: '50%',
                            width: 32, height: 32, cursor: 'pointer',
                            display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10
                        }}>
                        <X size={18} />
                    </button>

                    {/* 핸들바 */}
                    <div style={{ width: 36, height: 4, background: '#d1d5db', borderRadius: 2, margin: '-8px auto 16px' }} />

                    {/* 사진 */}
                    {placeDetails?.photos?.length > 0 && (
                        <div className="no-scrollbar" style={{ display: 'flex', gap: 8, overflowX: 'auto', marginBottom: 16, paddingBottom: 4 }}>
                            {placeDetails.photos.slice(0, 5).map((photo, idx) => (
                                <img key={idx} src={photo.getUrl({ maxWidth: 200, maxHeight: 150 })} alt=""
                                    style={{ width: 140, height: 100, objectFit: 'cover', borderRadius: 12, flexShrink: 0 }} />
                            ))}
                        </div>
                    )}

                    <span style={{ fontSize: 11, background: '#3b82f6', color: '#fff', padding: '4px 12px', borderRadius: 12, fontWeight: 600 }}>
                        {selectedPlace.tag}
                    </span>
                    <h2 style={{ fontSize: 20, fontWeight: 800, margin: '10px 0 6px', color: '#1e293b' }}>{selectedPlace.name}</h2>

                    {placeDetails?.rating && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                            <span style={{ fontSize: 16, fontWeight: 700, color: '#f59e0b' }}>★ {placeDetails.rating.toFixed(1)}</span>
                            <span style={{ fontSize: 12, color: '#64748b' }}>({placeDetails.user_ratings_total?.toLocaleString()}개)</span>
                            {placeDetails.price_level && <span style={{ fontSize: 12, color: '#10b981', fontWeight: 600 }}>{'¥'.repeat(placeDetails.price_level)}</span>}
                        </div>
                    )}

                    <p style={{ fontSize: 13, color: '#64748b', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <MapPin size={14} /> {selectedPlace.prefecture}
                    </p>

                    {placeDetails?.opening_hours?.weekday_text && (
                        <details style={{ marginTop: 10 }}>
                            <summary style={{ fontSize: 13, color: placeDetails.opening_hours.isOpen?.() ? '#10b981' : '#ef4444', cursor: 'pointer', fontWeight: 600 }}>
                                {placeDetails.opening_hours.isOpen?.() ? '🟢 영업 중' : '🔴 영업 종료'} - 영업시간
                            </summary>
                            <div style={{ fontSize: 12, color: '#64748b', marginTop: 6, paddingLeft: 8 }}>
                                {placeDetails.opening_hours.weekday_text.map((day, i) => <p key={i} style={{ margin: '2px 0' }}>{day}</p>)}
                            </div>
                        </details>
                    )}

                    {selectedPlace.memo && (
                        <div style={{ marginTop: 10, padding: 12, background: '#1e293b', borderRadius: 12, fontSize: 14, color: '#e2e8f0' }}>
                            💬 "{selectedPlace.memo}"
                        </div>
                    )}

                    {loadingDetails && (
                        <div style={{ textAlign: 'center', padding: 16, color: '#94a3b8' }}>
                            <Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} />
                        </div>
                    )}

                    {/* 리뷰 */}
                    {placeDetails?.reviews?.length > 0 && (
                        <div style={{ marginTop: 12 }}>
                            <h4 style={{ fontSize: 13, fontWeight: 700, marginBottom: 8, color: '#334155' }}>📝 리뷰</h4>
                            {placeDetails.reviews.slice(0, 2).map((review, idx) => (
                                <div key={idx} style={{ padding: 10, background: '#f8fafc', borderRadius: 10, marginBottom: 6, fontSize: 12 }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                                        <span style={{ fontWeight: 600 }}>{review.author_name}</span>
                                        <span style={{ color: '#f59e0b' }}>{'★'.repeat(review.rating)}</span>
                                    </div>
                                    <p style={{ color: '#64748b', margin: 0, lineHeight: 1.4 }}>
                                        {review.text?.slice(0, 120)}{review.text?.length > 120 ? '...' : ''}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}

                    <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
                        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedPlace.name)}`}
                            target="_blank" rel="noreferrer"
                            style={{ flex: 1, padding: '12px 0', background: '#1e3a8a', color: '#fff', textAlign: 'center', borderRadius: 12, textDecoration: 'none', fontSize: 14, fontWeight: 600 }}>
                            Google Maps
                        </a>
                        <button onClick={() => handleEdit(selectedPlace)}
                            style={{ padding: '12px 16px', background: '#fef3c7', color: '#d97706', border: 'none', borderRadius: 12, cursor: 'pointer', fontSize: 14 }}>
                            ✏️
                        </button>
                        <button onClick={() => handleDelete(selectedPlace.id)}
                            style={{ padding: '12px 16px', background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <Trash2 size={16} />
                        </button>
                    </div>
                </div>
            )}

            {/* ===== 바텀 시트 (장소 목록) ===== */}
            {!selectedPlace && (
                <div className={`bottom-sheet ${isDragging ? 'dragging' : ''}`}
                    style={{
                        position: 'fixed', bottom: 0, left: 0, right: 0, zIndex: 20,
                        height: sheetPixels,
                        background: '#fff', borderRadius: '20px 20px 0 0',
                        boxShadow: '0 -4px 24px rgba(0,0,0,0.08)',
                        display: 'flex', flexDirection: 'column',
                        overflow: 'hidden'
                    }}>
                    {/* 드래그 핸들 */}
                    <div
                        onTouchStart={handleDragStart}
                        onMouseDown={handleDragStart}
                        style={{
                            padding: '10px 16px 8px', cursor: 'grab', flexShrink: 0,
                            display: 'flex', flexDirection: 'column', alignItems: 'center'
                        }}>
                        <div style={{ width: 36, height: 4, background: '#d1d5db', borderRadius: 2, marginBottom: 10 }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                            <span style={{ fontSize: 14, fontWeight: 700, color: '#1e293b' }}>
                                📍 Places ({filteredPlaces.length})
                            </span>
                        </div>
                    </div>

                    {/* 장소 목록 */}
                    <div className="no-scrollbar" style={{ flex: 1, overflowY: 'auto', padding: '0 12px 16px' }}>
                        {loading ? (
                            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8' }}>
                                <Loader2 size={28} style={{ animation: 'spin 1s linear infinite' }} />
                            </div>
                        ) : filteredPlaces.length === 0 ? (
                            <div style={{ textAlign: 'center', padding: 32, color: '#94a3b8' }}>
                                <MapPin size={32} style={{ opacity: 0.3 }} />
                                <p style={{ marginTop: 8, fontSize: 13 }}>등록된 장소가 없습니다</p>
                            </div>
                        ) : filteredPlaces.map(place => (
                            <div key={place.id}
                                onClick={() => {
                                    setSelectedPlace(place);
                                    map?.panTo({ lat: place.lat, lng: place.lng });
                                    map?.setZoom(15);
                                }}
                                style={{
                                    padding: 14, marginBottom: 8, borderRadius: 14,
                                    border: '1px solid #f1f5f9', background: '#fafbfc',
                                    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 12
                                }}>
                                <div style={{
                                    width: 40, height: 40, background: '#eff6ff', borderRadius: 12,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0
                                }}>
                                    {place.tag?.match(/^(\p{Emoji})/u)?.[1] || '📍'}
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: 14, fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                        {place.name}
                                    </div>
                                    <div style={{ fontSize: 12, color: '#94a3b8', marginTop: 2 }}>
                                        {place.prefecture} · {place.tag}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ===== 장소 추가 모달 ===== */}
            {showAddModal && (
                <div className="overlay-enter" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end' }}>
                    <div className="slide-up" style={{ background: '#fff', borderRadius: '24px 24px 0 0', padding: '24px 20px', paddingBottom: 'max(24px, env(safe-area-inset-bottom))', width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
                        <div style={{ width: 36, height: 4, background: '#d1d5db', borderRadius: 2, margin: '0 auto 16px' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 800 }}>📍 장소 추가</h2>
                            <button onClick={() => setShowAddModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                                <X size={22} color="#94a3b8" />
                            </button>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>상호</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, fontSize: 15 }}>{newPlace.name}</div>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>도도부현</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: '#3b82f6' }}>📍 {newPlace.prefecture}</div>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 8 }}>태그</label>
                            <div className="no-scrollbar" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                                {TAGS.map(tag => (
                                    <button key={tag} onClick={() => setNewPlace({ ...newPlace, tag })}
                                        style={{
                                            padding: '8px 14px', borderRadius: 12, flexShrink: 0,
                                            border: newPlace.tag === tag ? '2px solid #3b82f6' : '2px solid #e2e8f0',
                                            background: newPlace.tag === tag ? '#eff6ff' : '#fff',
                                            fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap'
                                        }}>
                                        {tag}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>메모</label>
                            <textarea value={newPlace.memo} onChange={(e) => setNewPlace({ ...newPlace, memo: e.target.value })}
                                placeholder="추천 이유, 메뉴 등..." rows={3}
                                style={{ width: '100%', padding: 14, border: '2px solid #e2e8f0', borderRadius: 12, fontSize: 14, resize: 'none' }} />
                        </div>
                        <button onClick={handleSave} disabled={saving}
                            style={{
                                width: '100%', padding: 16,
                                background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
                                color: '#fff', border: 'none', borderRadius: 14, fontSize: 16, fontWeight: 700,
                                cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1
                            }}>
                            {saving ? '저장 중...' : '저장하기'}
                        </button>
                    </div>
                </div>
            )}

            {/* ===== 설정 모달 ===== */}
            {showSettings && (
                <div className="overlay-enter" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end' }}>
                    <div className="slide-up" style={{ background: '#fff', borderRadius: '24px 24px 0 0', padding: '24px 20px', paddingBottom: 'max(24px, env(safe-area-inset-bottom))', width: '100%' }}>
                        <div style={{ width: 36, height: 4, background: '#d1d5db', borderRadius: 2, margin: '0 auto 16px' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8 }}>
                                <Lock size={20} /> 비밀번호 설정
                            </h2>
                            <button onClick={() => setShowSettings(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                                <X size={22} color="#94a3b8" />
                            </button>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>현재 비밀번호</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: dbPassword ? '#1e3a8a' : '#94a3b8' }}>
                                {dbPassword || '설정 안됨'}
                            </div>
                        </div>
                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>새 비밀번호</label>
                            <input type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="비워두면 비밀번호 해제"
                                style={{ width: '100%', padding: 14, border: '2px solid #e2e8f0', borderRadius: 12, fontSize: 14 }} />
                        </div>
                        <button onClick={handleUpdatePassword}
                            style={{ width: '100%', padding: 16, background: '#1e3a8a', color: '#fff', border: 'none', borderRadius: 12, fontSize: 16, fontWeight: 700, cursor: 'pointer' }}>
                            저장
                        </button>
                    </div>
                </div>
            )}

            {/* ===== 수정 모달 ===== */}
            {showEditModal && editPlace && (
                <div className="overlay-enter" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-end' }}>
                    <div className="slide-up" style={{ background: '#fff', borderRadius: '24px 24px 0 0', padding: '24px 20px', paddingBottom: 'max(24px, env(safe-area-inset-bottom))', width: '100%', maxHeight: '85vh', overflowY: 'auto' }}>
                        <div style={{ width: 36, height: 4, background: '#d1d5db', borderRadius: 2, margin: '0 auto 16px' }} />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
                            <h2 style={{ fontSize: 18, fontWeight: 800 }}>✏️ 장소 수정</h2>
                            <button onClick={() => setShowEditModal(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}>
                                <X size={22} color="#94a3b8" />
                            </button>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>장소 이름</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, fontWeight: 600, color: '#1e3a8a' }}>{editPlace.name}</div>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>도도부현</label>
                            <div style={{ padding: 14, background: '#f8fafc', borderRadius: 12, color: '#64748b' }}>{editPlace.prefecture}</div>
                        </div>
                        <div style={{ marginBottom: 16 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 8 }}>태그</label>
                            <div className="no-scrollbar" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 4 }}>
                                {TAGS.map(tag => (
                                    <button key={tag} type="button" onClick={() => setEditPlace({ ...editPlace, tag })}
                                        style={{
                                            padding: '8px 14px', borderRadius: 20, border: 'none', flexShrink: 0,
                                            fontSize: 13, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
                                            background: editPlace.tag === tag ? '#3b82f6' : '#f1f5f9',
                                            color: editPlace.tag === tag ? '#fff' : '#64748b'
                                        }}>
                                        {tag}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div style={{ marginBottom: 20 }}>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#64748b', display: 'block', marginBottom: 6 }}>메모</label>
                            <textarea value={editPlace.memo || ''} onChange={(e) => setEditPlace({ ...editPlace, memo: e.target.value })}
                                placeholder="메모를 입력하세요" rows={3}
                                style={{ width: '100%', padding: 14, border: '2px solid #e2e8f0', borderRadius: 14, fontSize: 14, resize: 'none', boxSizing: 'border-box' }} />
                        </div>
                        <div style={{ display: 'flex', gap: 10 }}>
                            <button onClick={() => setShowEditModal(false)}
                                style={{ flex: 1, padding: 14, background: '#f1f5f9', color: '#64748b', border: 'none', borderRadius: 14, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                                취소
                            </button>
                            <button onClick={handleEditSave} disabled={saving}
                                style={{
                                    flex: 1, padding: 14,
                                    background: 'linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%)',
                                    color: '#fff', border: 'none', borderRadius: 14, fontSize: 14, fontWeight: 600,
                                    cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1
                                }}>
                                {saving ? '저장 중...' : '수정 완료'}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
