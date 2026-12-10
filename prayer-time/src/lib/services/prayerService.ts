export interface PrayerTime {
    name: string;
    time: string;
}

export interface Slide {
    id: number;
    /** Kunci unik per gambar (konten + gambar) */
    key: string;
    /** Lama tampil slide ini, dalam detik */
    durationSeconds: number;
    title: string;
    description: string;
    category: string;
    imageUrl: string;
    blurUrl: string;
}

export interface SidebarEvent {
    id: number;
    dayTime: string;
    title: string;
    imageUrl?: string;
    isActive?: boolean;
    dateStr?: string;
    timeStr?: string;
    place?: string;
}

export interface PrayerData {
    prayerTimes: PrayerTime[];
    hijriDate?: string;
    error?: string;
}

interface OneDayPrayerTimeDto {
    fajr: string;
    dhuhr: string;
    asr: string;
    maghrib: string;
    isha: string;
    hijriDate: string;
}

interface ContentResponseDto {
    id: number;
    title: string;
    active: boolean;
    url: string;
    images?: { id: number; order_index: number; url: string }[];
    duration_seconds?: number;
}

export interface SlideQuery {
    lat?: number;
    long?: number;
    /** Waktu acuan (Time Machine). Kosong = sekarang. */
    time?: Date;
}

const DEFAULT_SLIDE_SECONDS = 6;

export const getPrayerData = async (lat?: number, long?: number, referenceDate?: Date): Promise<PrayerData> => {
    let prayerTimes: PrayerTime[] = [];
    let error: string | undefined;
    let hijriDate: string | undefined;

    try {
        // Default to Jakarta, Today (or simulated time)
        const latitude = lat ?? -6.1751;
        const longitude = long ?? 106.8650;
        const now = referenceDate ?? new Date();
        const year = now.getFullYear();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const day = String(now.getDate()).padStart(2, '0');
        const dateStr = `${year}-${month}-${day}`;

        const response = await fetch(`/api/prayers/by-coordinate?latitude=${latitude}&longitude=${longitude}&date=${dateStr}`);

        if (response.ok) {
            const data: OneDayPrayerTimeDto = await response.json();
            // Map HH:mm:ss to HH:mm
            const formatTime = (t: string) => t.substring(0, 5);
            hijriDate = data.hijriDate;

            prayerTimes = [
                { name: "Subuh", time: formatTime(data.fajr) },
                { name: "Dzuhur", time: formatTime(data.dhuhr) },
                { name: "Ashar", time: formatTime(data.asr) },
                { name: "Maghrib", time: formatTime(data.maghrib) },
                { name: "Isya", time: formatTime(data.isha) }
            ];
        } else {
            console.error("Failed to fetch prayer times:", response.status);
            error = "Gagal memuat jadwal sholat. Silakan cek koneksi server.";
            prayerTimes = [];
        }
    } catch (e) {
        console.error("Error fetching prayer times:", e);
        error = "Gagal terhubung ke server.";
        prayerTimes = [];
    }

    return {
        prayerTimes,
        hijriDate,
        error
    };
};

export const getSlides = async (query: SlideQuery = {}): Promise<Slide[]> => {
    // Default slides (fallback)
    let slides: Slide[] = [
        {
            id: 0,
            key: 'fallback',
            durationSeconds: DEFAULT_SLIDE_SECONDS,
            category: "-",
            title: "-",
            description: "Konten tidak tersedia",
            imageUrl: "https://images.unsplash.com/photo-1590073844006-33379778ae09?auto=format&fit=crop&w=1200&q=80",
            blurUrl: "https://images.unsplash.com/photo-1590073844006-33379778ae09?auto=format&fit=crop&w=1200&q=80"
        }
    ];

    try {
        const params = new URLSearchParams();
        if (query.lat !== undefined && query.long !== undefined) {
            params.set('latitude', String(query.lat));
            params.set('longitude', String(query.long));
        }
        if (query.time) params.set('time', query.time.toISOString());
        const qs = params.toString();
        const contentResponse = await fetch(`/api/contents/active${qs ? `?${qs}` : ''}`);
        if (contentResponse.ok) {
            const contents: ContentResponseDto[] = await contentResponse.json();
            // Satu konten bisa berisi beberapa gambar (grup); tiap gambar jadi satu slide berurutan.
            const fromApi = contents.flatMap((content) => {
                const duration = content.duration_seconds ?? DEFAULT_SLIDE_SECONDS;
                const images = content.images?.length
                    ? [...content.images].sort((a, b) => a.order_index - b.order_index)
                    : [{ id: 0, order_index: 0, url: content.url }];
                return images.map((image) => ({
                    id: content.id,
                    key: `${content.id}-${image.id}`,
                    durationSeconds: duration,
                    title: content.title,
                    description: content.title,
                    category: "-",
                    imageUrl: image.url,
                    blurUrl: image.url
                }));
            });
            if (fromApi.length > 0) slides = fromApi;
        } else {
            console.error("Failed to fetch active contents:", contentResponse.status);
        }
    } catch (e) {
        console.error("Error fetching active contents:", e);
    }

    return slides;
};

interface StudySessionDto {
    id: number;
    title: string;
    place: string;
    date: string;
    time: string;
    url?: string;
}

export const getSidebarEvents = async (): Promise<SidebarEvent[]> => {
    try {
        const response = await fetch('/api/study-sessions/active');
        if (response.ok) {
            const sessions: StudySessionDto[] = await response.json();
            return sessions.map((session) => {
                const date = new Date(session.date);
                const days = ['Ahad', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
                const dayName = days[date.getDay()];
                const timeStr = session.time.substring(0, 5);

                return {
                    id: session.id,
                    dayTime: `${dayName} | ${timeStr} WIB`,
                    title: session.title,
                    imageUrl: session.url ? `${session.url}` : undefined,
                    isActive: false,
                    dateStr: new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(date),
                    timeStr: `${timeStr} WIB`,
                    place: session.place
                };
            });
        }
    } catch (e) {
        console.error('Error fetching study sessions:', e);
    }

    // Fallback data
    return [
        {
            id: 1,
            dayTime: 'Selasa | 13:00 WIB',
            title: 'Kitab Bulughul Maram',
            imageUrl: 'https://images.unsplash.com/photo-1518991033282-3e28d488f723?auto=format&fit=crop&w=200&q=80',
            isActive: true,
            dateStr: 'Selasa, 1 Januari 2024',
            timeStr: '13:00 WIB',
            place: 'Masjid Raya Bintaro Jaya'
        }
    ];
};
