<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { getCookie } from '$lib/utils';
	import Toast from '$lib/components/admin/Toast.svelte';
	import { setContentStats } from '$lib/adminStats.svelte';
	import { DAYS, PRAYERS, formatDate, tileFor, type Content } from '$lib/contentSchedule';

	// Halaman timeline jadwal tayang (M3), mengikuti prototipe Timeline.dc.html.
	// Semua jam dalam menit sejak 00:00 WIB, sama seperti GET /api/contents/timeline.

	type Win = { start: number; end: number; held: boolean; prayer?: string };
	type TContent = {
		id: number;
		title: string;
		is_priority: boolean;
		duration_seconds: number;
		windows: Win[];
		reason: string;
		airtime_minutes: number;
		held_minutes: number;
	};
	type Timeline = {
		date: string;
		day_of_week: number;
		range: { start: number; end: number };
		prayers: { key: string; label: string; time: string; minutes: number }[];
		adzan_blocks: { prayer: string; start: number; end: number }[];
		priority_zones: { start: number; end: number }[];
		gaps: { start: number; end: number }[];
		contents: TContent[];
	};
	type WeekDay = { date: string; day_of_week: number; content_count: number; has_gap: boolean };

	const TW = 860; // lebar area jalur (px), sama dengan prototipe
	const MONTHS = [
		'Jan',
		'Feb',
		'Mar',
		'Apr',
		'Mei',
		'Jun',
		'Jul',
		'Agu',
		'Sep',
		'Okt',
		'Nov',
		'Des'
	];
	const PRAYER_LABEL: Record<string, string> = Object.fromEntries(
		PRAYERS.map((p) => [p.key, p.label])
	);

	const pad = (n: number) => (n < 10 ? '0' : '') + n;
	const hm = (t: number) => {
		t = Math.max(0, Math.min(1439, Math.round(t)));
		return pad(Math.floor(t / 60)) + ':' + pad(t % 60);
	};
	const parseHm = (v: string | null) => {
		const m = v ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v) : null;
		return m ? Number(m[1]) * 60 + Number(m[2]) : null;
	};
	const dnum = (v: string) => {
		const p = v.split('-');
		return Date.UTC(+p[0], +p[1] - 1, +p[2]) / 864e5;
	};
	const addDays = (v: string, n: number) =>
		new Date((dnum(v) + n) * 864e5).toISOString().slice(0, 10);
	const wday = (v: string) => new Date(dnum(v) * 864e5).getUTCDay();
	const fmtDate = (v: string) => formatDate(v);
	const isDate = (v: string | null): v is string =>
		!!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(dnum(v));

	/** Tanggal dan menit sekarang di WIB (UTC+7, tanpa DST). */
	function wibNow() {
		const d = new Date(Date.now() + 7 * 3600_000);
		return {
			date: d.toISOString().slice(0, 10),
			minutes: d.getUTCHours() * 60 + d.getUTCMinutes()
		};
	}

	const initialNow = wibNow();
	const params = page.url.searchParams;
	let today = $state(initialNow.date);
	let nowMin = $state(initialNow.minutes);
	let date = $state(isDate(params.get('tanggal')) ? params.get('tanggal')! : initialNow.date);
	const initialCursor = parseHm(params.get('jam')) ?? Math.round(initialNow.minutes / 5) * 5;
	let cursor = $state(initialCursor);
	let zoom = $state<'day' | 'focus'>('day');
	let focusStart = $state(Math.max(0, Math.min(1080, initialCursor - 180)));
	let hideOff = $state(false);
	let selId = $state<number | null>(Number(params.get('konten')) || null);
	let toast = $state('');
	let toastTimer: ReturnType<typeof setTimeout>;

	let timeline = $state<Timeline | null>(null);
	let week = $state<WeekDay[]>([]);
	let details = $state<Record<number, Content>>({});
	let loadError = $state('');
	let loading = $state(true);

	function flash(msg: string) {
		toast = msg;
		clearTimeout(toastTimer);
		toastTimer = setTimeout(() => (toast = ''), 2400);
	}

	const auth = () => ({ Authorization: `Bearer ${getCookie('jwt')}` });

	let loadSeq = 0;
	async function load(d: string) {
		const seq = ++loadSeq;
		loadError = '';
		try {
			const [tRes, wRes, cRes] = await Promise.all([
				fetch(`/api/contents/timeline?date=${d}`, { headers: auth() }),
				fetch(`/api/contents/timeline/week?date=${d}`, { headers: auth() }),
				fetch('/api/contents')
			]);
			if (seq !== loadSeq) return;
			if (tRes.status === 401 || tRes.status === 403) {
				goto(resolve('/login'));
				return;
			}
			if (!tRes.ok) {
				loadError = `Gagal memuat timeline (${tRes.status}).`;
				return;
			}
			timeline = await tRes.json();
			if (wRes.ok) week = (await wRes.json()).days;
			if (cRes.ok) {
				const list: Content[] = await cRes.json();
				details = Object.fromEntries(list.map((c) => [c.id, c]));
				setContentStats(list);
			}
		} catch (e) {
			console.error('Failed to load timeline', e);
			if (seq === loadSeq) loadError = 'Gagal terhubung ke server.';
		} finally {
			if (seq === loadSeq) loading = false;
		}
	}

	function syncUrl() {
		const q = [
			...(date !== today ? [`tanggal=${date}`] : []),
			...(selId ? [`konten=${selId}`] : [])
		].join('&');
		// Path sudah lewat resolve(); aturan lint belum mengenali tambahan query string.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(`${resolve('/admin/timeline')}${q ? `?${q}` : ''}`, {
			replaceState: true,
			noScroll: true,
			keepFocus: true
		});
	}

	function setDate(d: string) {
		if (!isDate(d) || d === date) return;
		date = d;
		syncUrl();
		load(d);
	}

	function select(id: number | null) {
		selId = id;
		syncUrl();
	}

	onMount(() => {
		load(date);
		// Garis "sekarang" bergerak tiap menit.
		const timer = setInterval(() => {
			const n = wibNow();
			nowMin = n.minutes;
			if (n.date !== today) today = n.date;
		}, 30_000);
		return () => {
			clearInterval(timer);
			clearTimeout(toastTimer);
		};
	});

	// ---------------------------------------------------------------------
	// Teks aturan (format prototipe)
	// ---------------------------------------------------------------------
	function dayList(days: number[]) {
		if (days.length === 0 || days.length === 7) return 'Setiap hari';
		return [...days]
			.sort()
			.map((d) => DAYS[d])
			.join(', ');
	}
	const prayerNames = (c: Content) =>
		PRAYERS.filter((p) => c.prayers.includes(p.key)).map((p) => p.label);
	const turnSeconds = (c: TContent) =>
		c.duration_seconds * Math.max(1, details[c.id]?.images?.length ?? 1);

	function ruleShort(t: TContent) {
		const c = details[t.id];
		if (!c) return `${t.duration_seconds} dtk`;
		const names = prayerNames(c);
		let r =
			c.schedule_mode === 'always'
				? 'Sepanjang hari'
				: c.schedule_mode === 'fixed_time'
					? `${c.start_time}–${c.end_time}`
					: (names.length === 5 ? '5 waktu' : names.join(', ')) +
						' ' +
						(c.minutes_before ? `−${c.minutes_before}/` : '') +
						`+${c.minutes_after} mnt`;
		if (dayList(c.days_of_week) !== 'Setiap hari') r += ' · ' + dayList(c.days_of_week);
		if (c.end_date) r += ' · s/d ' + formatDate(c.end_date, false);
		const n = c.images?.length ?? 1;
		return r + ' · ' + (n > 1 ? `${n} × ${c.duration_seconds}` : c.duration_seconds) + ' dtk';
	}

	function ruleLong(t: TContent) {
		const c = details[t.id];
		if (!c) return '';
		const p = [dayList(c.days_of_week)];
		if (c.schedule_mode === 'always') p.push('sepanjang hari');
		if (c.schedule_mode === 'fixed_time') p.push(`pukul ${c.start_time} sampai ${c.end_time} WIB`);
		if (c.schedule_mode === 'prayer_relative') {
			const names = prayerNames(c);
			p.push(
				`${c.minutes_before} menit sebelum sampai ${c.minutes_after} menit sesudah ` +
					(names.length === 5 ? 'setiap sholat' : 'sholat ' + names.join(', '))
			);
		}
		if (c.start_date || c.end_date)
			p.push(
				'berlaku ' +
					(c.start_date ? fmtDate(c.start_date) : '') +
					' sampai ' +
					(c.end_date ? fmtDate(c.end_date) : '')
			);
		return p.join(', ') + '.';
	}

	// ---------------------------------------------------------------------
	// Turunan dari data timeline
	// ---------------------------------------------------------------------
	const isToday = $derived(date === today);
	const T0 = $derived(zoom === 'day' ? (timeline?.range.start ?? 240) : focusStart);
	const T1 = $derived(zoom === 'day' ? (timeline?.range.end ?? 1320) : focusStart + 360);
	const X = (t: number) =>
		Math.round(((Math.max(T0, Math.min(T1, t)) - T0) / (T1 - T0)) * TW * 10) / 10;

	const data = $derived.by(() => {
		const list = [...(timeline?.contents ?? [])];
		const first = (c: TContent) => (c.windows.length ? c.windows[0].start : 9999);
		list.sort((a, b) => {
			if (!!a.reason !== !!b.reason) return a.reason ? 1 : -1;
			const sa = first(a),
				sb = first(b);
			if ((sa === 0) !== (sb === 0)) return sa === 0 ? 1 : -1;
			return sa - sb;
		});
		return list;
	});

	const adzanAt = (t: number) =>
		timeline?.adzan_blocks.find((a) => t >= a.start && t < a.end)?.prayer ?? null;
	const covers = (c: TContent, t: number, held: boolean) =>
		c.windows.some((w) => w.held === held && t >= w.start && t < w.end);
	const activeAt = (t: number) => data.filter((c) => covers(c, t, false));
	const heldAt = (t: number) => data.filter((c) => covers(c, t, true));

	const sel = $derived(selId ? (data.find((c) => c.id === selId) ?? null) : null);

	const lanes = $derived(
		data
			.filter((c) => !(hideOff && c.reason))
			.map((c) => {
				const isSel = sel?.id === c.id;
				const tile = tileFor(c.id);
				const mode = details[c.id]?.schedule_mode;
				const bars = c.windows.flatMap((w) => {
					if (w.end <= T0 || w.start >= T1 || w.end - w.start < 1) return [];
					const x = X(w.start),
						width = Math.max(X(w.end) - x, 4);
					const label = w.held
						? width > 60
							? 'Ditahan'
							: ''
						: mode === 'always'
							? width > 110
								? 'Sepanjang hari'
								: ''
							: w.prayer
								? width > 90
									? `${PRAYER_LABEL[w.prayer]} ${hm(w.start)}–${hm(w.end)}`
									: width > 46
										? PRAYER_LABEL[w.prayer]
										: ''
								: width > 80
									? `${hm(w.start)}–${hm(w.end)}`
									: '';
					return [
						{
							x,
							w: width,
							label,
							title:
								`${c.title}, ${hm(w.start)}–${hm(Math.min(w.end, 1439))}` +
								(w.held ? ' (ditahan konten prioritas)' : ''),
							bg: w.held
								? `repeating-linear-gradient(45deg, ${tile[0]} 0 4px, #ffffff 4px 8px)`
								: tile[0],
							ink: w.held ? '#3a3533' : tile[2],
							op: w.held ? 0.7 : 1,
							outline: isSel ? '2px solid #3a3533' : c.is_priority ? '2px solid #9a3412' : 'none'
						}
					];
				});
				return {
					c,
					tile,
					image: details[c.id]?.images?.[0]?.url,
					rule: ruleShort(c),
					bars,
					isSel
				};
			})
	);

	const density = $derived.by(() => {
		const bin = zoom === 'day' ? 10 : 5;
		const out: { h: number; bg: string; title: string }[] = [];
		if (!timeline) return out;
		for (let b = T0; b < T1; b += bin) {
			const mid = b + bin / 2,
				a = adzanAt(mid),
				n = a ? 0 : activeAt(mid).length;
			const gap = !a && n === 0;
			out.push({
				h: a ? 48 : gap ? 48 : 8 + n * 8,
				bg: a
					? 'rgba(179,61,61,0.35)'
					: gap
						? 'repeating-linear-gradient(45deg, #ea580c 0 2px, #fed7aa 2px 5px)'
						: n >= 4
							? '#3a3533'
							: '#797166',
				title: hm(b) + (a ? ` · Adzan ${PRAYER_LABEL[a]}` : ` · ${n} slide`)
			});
		}
		return out;
	});

	const ticks = $derived.by(() => {
		const step = zoom === 'day' ? 120 : 30,
			out = [];
		for (let k = Math.ceil(T0 / step) * step; k <= T1; k += step)
			out.push({ x: X(k), label: hm(k % 1440), tx: k <= T0 ? '0' : k >= T1 ? '-100%' : '-50%' });
		return out;
	});

	const prayerLines = $derived(
		(timeline?.prayers ?? [])
			.filter((p) => p.minutes >= T0 && p.minutes <= T1)
			.map((p) => ({
				x: X(p.minutes),
				w: Math.max(X(p.minutes + 5) - X(p.minutes), 3),
				label: `${p.label} ${p.time}`
			}))
	);

	const zoneBands = $derived(
		(timeline?.priority_zones ?? [])
			.filter((z) => z.end > T0 && z.start < T1)
			.map((z) => ({ x: X(z.start), w: Math.max(X(z.end) - X(z.start), 3) }))
	);

	// Panel "Di layar pukul …"
	const cAdz = $derived(timeline ? adzanAt(cursor) : null);
	const cAct = $derived(cAdz ? [] : activeAt(cursor));
	const cLoop = $derived(cAct.reduce((a, c) => a + turnSeconds(c), 0));
	const cHeld = $derived(cAdz ? [] : heldAt(cursor));
	const cZone = $derived(
		timeline?.priority_zones.find((z) => cursor >= z.start && cursor < z.end) ?? null
	);
	const adzanEnd = $derived(
		cAdz ? (timeline?.adzan_blocks.find((a) => a.prayer === cAdz)?.end ?? 0) : 0
	);

	const nextEvents = $derived.by(() => {
		const ev: [number, string, string][] = [];
		for (const c of data) {
			// Bagian yang ditahan bukan perubahan di layar; pakai jendela utuhnya.
			const spans: [number, number][] = [];
			for (const w of c.windows) {
				const last = spans[spans.length - 1];
				if (last && last[1] === w.start) last[1] = w.end;
				else spans.push([w.start, w.end]);
			}
			for (const [s, e] of spans) {
				if (s > cursor && s < 1440) ev.push([s, `Mulai: ${c.title}`, '#3a3533']);
				if (e > cursor && e < 1440) ev.push([e, `Selesai: ${c.title}`, '#6b655e']);
			}
		}
		for (const p of timeline?.prayers ?? [])
			if (p.minutes > cursor) ev.push([p.minutes, `Layar Adzan ${p.label} (5 menit)`, '#b33d3d']);
		ev.sort((a, b) => a[0] - b[0]);
		for (const z of timeline?.priority_zones ?? []) {
			if (z.start > cursor)
				ev.push([z.start, 'Mode prioritas mulai, konten biasa ditahan', '#9a3412']);
			if (z.end > cursor && z.end < 1440)
				ev.push([z.end, 'Mode prioritas selesai, konten biasa kembali', '#9a3412']);
		}
		ev.sort((a, b) => a[0] - b[0] || (a[2] === '#9a3412' ? 1 : -1));
		const out = ev.slice(0, 3).map((e) => ({ time: hm(e[0]), text: e[1], color: e[2] }));
		return out.length
			? out
			: [{ time: '', text: 'Tidak ada perubahan lagi hari ini', color: '#6b655e' }];
	});

	const onCount = $derived(data.filter((c) => !c.reason).length);

	const selV = $derived.by(() => {
		if (!sel) return null;
		const c = details[sel.id];
		const mins = sel.airtime_minutes;
		const raw = sel.windows.reduce<[number, number][]>((acc, w) => {
			const last = acc[acc.length - 1];
			if (last && last[1] === w.start) last[1] = w.end;
			else acc.push([w.start, w.end]);
			return acc;
		}, []);
		const n = c?.images?.length ?? 1;
		const v = {
			title: sel.title,
			tile: tileFor(sel.id)[0],
			image: c?.images?.[0]?.url,
			dur:
				n > 1
					? `${n} gambar × ${sel.duration_seconds} detik per tampil`
					: `${sel.duration_seconds} detik per tampil`,
			rule:
				ruleLong(sel) +
				(sel.reason
					? ` Tidak tayang di tanggal ini: ${sel.reason.charAt(0).toLowerCase()}${sel.reason.slice(1)}.`
					: ''),
			windows: raw.length
				? raw
						.map(([s, e]) => (s === 0 && e === 1440 ? 'Sepanjang hari' : `${hm(s)}–${hm(e)}`))
						.join(', ')
				: 'Tidak ada',
			prio: sel.is_priority,
			airtime: raw.length
				? '≈ ' + (mins >= 60 ? `${Math.floor(mins / 60)} jam ${mins % 60} mnt` : `${mins} mnt`)
				: '0 mnt',
			note: '',
			noteBg: '',
			noteFg: ''
		};
		const win = raw.reduce((a, [s, e]) => a + Math.min(e, 1440) - s, 0);
		if (sel.is_priority && win >= 180)
			Object.assign(v, {
				noteBg: '#fbebeb',
				noteFg: '#9b2c2c',
				note: `Jendela tayangnya ${Math.round(win / 60)} jam. Selama itu semua konten biasa tertahan. Prioritas paling pas untuk jendela pendek, misalnya menjelang sholat.`
			});
		else if (sel.is_priority)
			Object.assign(v, {
				noteBg: '#fff7ed',
				noteFg: '#9a3412',
				note: 'Saat konten ini tayang, hanya konten prioritas lain yang ikut berputar.'
			});
		else if (sel.held_minutes > 0)
			Object.assign(v, {
				noteBg: '#f7f6f3',
				noteFg: '#4a4643',
				note: `Ditahan ${sel.held_minutes} menit hari ini karena ada konten prioritas.`
			});
		return v;
	});

	const weekView = $derived.by(() => {
		const start = addDays(date, -wday(date));
		return Array.from({ length: 7 }, (_, i) => {
			const d = addDays(start, i);
			const info = week.find((w) => w.date === d);
			const on = d === date,
				gap = !!info?.has_gap,
				cnt = info?.content_count;
			const meta = cnt === undefined ? '' : `${cnt} konten${gap ? ' · ada celah' : ''}`;
			return {
				d,
				day: DAYS[i],
				num: `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`,
				tag: d === today ? 'Hari ini' : '',
				meta,
				metaFg: on ? '#ded9d1' : gap ? '#9a3412' : '#4a4643',
				aria:
					`${DAYS[i]} ${fmtDate(d)}` +
					(cnt === undefined ? '' : `, ${cnt} konten${gap ? ', ada celah kosong' : ''}`),
				on,
				bg: on ? '#4a4643' : '#ffffff',
				fg: on ? '#ffffff' : '#3a3533',
				border: on ? '#4a4643' : gap ? '#fed7aa' : '#e5e2dd'
			};
		});
	});

	const seg = (on: boolean) =>
		`background: ${on ? '#ffffff' : 'transparent'}; color: ${on ? '#3a3533' : '#4a4643'}; box-shadow: ${on ? '0 1px 3px rgba(0,0,0,0.12)' : 'none'}; font-weight: ${on ? 800 : 600}`;

	function goToday() {
		const n = wibNow();
		nowMin = n.minutes;
		cursor = n.minutes;
		focusStart = Math.max(0, Math.min(1080, n.minutes - 180));
		if (date !== n.date) setDate(n.date);
	}

	function setZoom(z: 'day' | 'focus') {
		if (z === 'focus') focusStart = Math.max(0, Math.min(1080, cursor - 180));
		zoom = z;
	}

	let savingPrio = $state(false);
	async function togglePrio() {
		if (!sel || savingPrio) return;
		const next = !sel.is_priority;
		const id = sel.id;
		savingPrio = true;
		const formData = new FormData();
		formData.append('contentRequestDto', JSON.stringify({ is_priority: next }));
		try {
			const res = await fetch(`/api/contents/${id}`, {
				method: 'PUT',
				headers: auth(),
				body: formData
			});
			if (res.ok) {
				flash(next ? 'Ditandai prioritas' : 'Prioritas dilepas');
				await load(date);
			} else {
				const body = await res.json().catch(() => null);
				flash(body?.message || 'Gagal mengubah prioritas.');
			}
		} catch (e) {
			console.error('Toggle priority error', e);
			flash('Gagal terhubung ke server.');
		} finally {
			savingPrio = false;
		}
	}

	const tileStyle = (bg: string, image?: string) =>
		`background: ${bg}${image ? ` url("${image}") center / cover no-repeat` : ''}`;
</script>

<svelte:head>
	<title>Jadwal tayang · Panel Takmir</title>
</svelte:head>

<div class="tl-page">
	<header class="tl-header">
		<div style="display: flex; flex-direction: column; gap: 6px">
			<span
				style="font-size: 12px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #6b655e"
				>Konten slide · Timeline</span
			>
			<h1
				style="margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -0.02em; color: #3a3533"
			>
				Jadwal tayang {DAYS[wday(date)]}, {fmtDate(date)}
			</h1>
			<span style="font-size: 14px; color: #4a4643"
				>{isToday ? 'Hari ini · ' : ''}{onCount} dari {data.length} konten tayang · jam sholat untuk
				lokasi masjid</span
			>
		</div>
		<div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center">
			<div
				style="display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 14px; background: #ffffff; border: 1px solid #e5e2dd"
			>
				<button
					type="button"
					onclick={() => setDate(addDays(date, -1))}
					aria-label="Hari sebelumnya"
					style="width: 36px; height: 36px; border: none; border-radius: 10px; background: transparent; font: inherit; font-size: 18px; font-weight: 800; color: #3a3533"
					>‹</button
				>
				<button
					type="button"
					onclick={goToday}
					style="height: 36px; padding: 0 12px; border: none; border-radius: 10px; background: {isToday
						? '#4a4643'
						: 'transparent'}; color: {isToday
						? '#ffffff'
						: '#3a3533'}; font: inherit; font-size: 13px; font-weight: 800">Hari ini</button
				>
				<button
					type="button"
					onclick={() => setDate(addDays(date, 1))}
					aria-label="Hari berikutnya"
					style="width: 36px; height: 36px; border: none; border-radius: 10px; background: transparent; font: inherit; font-size: 18px; font-weight: 800; color: #3a3533"
					>›</button
				>
			</div>
			<label
				style="display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 12px; border-radius: 14px; background: #ffffff; border: 1px solid #e5e2dd; font-size: 13px; font-weight: 700; color: #4a4643"
				>Tanggal
				<input
					type="date"
					value={date}
					onchange={(e) => setDate((e.currentTarget as HTMLInputElement).value)}
					style="border: none; background: transparent; font: inherit; font-size: 14px; font-weight: 800; color: #3a3533; outline-offset: 2px"
				/>
			</label>
			<div
				role="group"
				aria-label="Rentang tampilan"
				style="display: flex; gap: 2px; padding: 4px; border-radius: 14px; background: #ede9e3"
			>
				<button
					type="button"
					onclick={() => setZoom('day')}
					aria-pressed={zoom === 'day'}
					style="height: 36px; padding: 0 14px; border: none; border-radius: 10px; font: inherit; font-size: 13px; {seg(
						zoom === 'day'
					)}">Sehari penuh</button
				>
				<button
					type="button"
					onclick={() => setZoom('focus')}
					aria-pressed={zoom === 'focus'}
					style="height: 36px; padding: 0 14px; border: none; border-radius: 10px; font: inherit; font-size: 13px; {seg(
						zoom === 'focus'
					)}">Fokus 6 jam</button
				>
			</div>
			<button
				type="button"
				onclick={() => (hideOff = !hideOff)}
				aria-pressed={hideOff}
				style="height: 44px; padding: 0 14px; border: 1.5px solid {hideOff
					? '#4a4643'
					: '#e5e2dd'}; border-radius: 14px; background: {hideOff
					? '#4a4643'
					: '#ffffff'}; color: {hideOff
					? '#ffffff'
					: '#3a3533'}; font: inherit; font-size: 13px; font-weight: 700"
				>Hanya yang tayang hari ini</button
			>
		</div>
	</header>

	<nav aria-label="Pilih hari dalam minggu ini" class="tl-week">
		{#each weekView as w (w.d)}
			<button
				type="button"
				onclick={() => setDate(w.d)}
				aria-pressed={w.on}
				aria-label={w.aria}
				style="display: flex; flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 12px; border-radius: 14px; border: 1.5px solid {w.border}; background: {w.bg}; color: {w.fg}; font: inherit; text-align: left"
			>
				<span
					style="display: flex; justify-content: space-between; width: 100%; font-size: 12px; font-weight: 700"
					><span>{w.day}</span><span>{w.tag}</span></span
				>
				<span style="font-size: 18px; font-weight: 800">{w.num}</span>
				<span style="font-size: 11px; font-weight: 700; color: {w.metaFg}">{w.meta}&#8203;</span>
			</button>
		{/each}
	</nav>

	{#if timeline && timeline.gaps.length > 0}
		<div
			role="note"
			style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 12px 16px; border-radius: 14px; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; font-size: 13px; font-weight: 700"
		>
			<span
				style="width: 10px; height: 10px; border-radius: 3px; background: repeating-linear-gradient(45deg, #ea580c 0 2px, #fed7aa 2px 4px)"
			></span>
			<span
				>Layar kosong (hanya jam dan jadwal sholat) pada {timeline.gaps
					.map((g) => `${hm(g.start)}–${hm(g.end)}`)
					.join(', ')}. Tambahkan konten atau perpanjang jadwal agar tidak ada jeda.</span
			>
		</div>
	{/if}
	{#if timeline && timeline.prayers.length === 0}
		<div
			role="note"
			style="padding: 12px 16px; border-radius: 14px; background: #fbebeb; color: #9b2c2c; font-size: 13px; font-weight: 700"
		>
			Waktu sholat untuk tanggal ini gagal dimuat. Konten relatif sholat dan Layar Adzan belum
			terlihat di timeline.
		</div>
	{/if}
	{#if loadError}
		<div
			role="alert"
			style="padding: 12px 16px; border-radius: 14px; background: #fbebeb; color: #9b2c2c; font-size: 13px; font-weight: 700"
		>
			{loadError}
		</div>
	{/if}

	<section
		aria-label="Timeline tayang (geser ke samping di layar kecil)"
		style="max-width: 100%; box-sizing: border-box; background: #ffffff; border-radius: 24px; border: 1px solid #eeebe6; padding: 20px; box-shadow: 0 10px 30px -10px rgba(0,0,0,0.05); display: flex; flex-direction: column"
	>
		<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
		<div
			tabindex="0"
			aria-label="Isi timeline, geser ke samping di layar kecil"
			class="tl-scroll"
			style="overflow-x: auto; overflow-y: hidden; display: flex; flex-direction: column"
		>
			<div style="display: flex; align-items: flex-end; height: 56px">
				<div
					style="position: sticky; left: 0; z-index: 4; background: #ffffff; align-self: stretch; justify-content: flex-end; width: var(--tl-name); flex-shrink: 0; display: flex; flex-direction: column; gap: 2px; padding-bottom: 4px"
				>
					<span style="font-size: 13px; font-weight: 800; color: #3a3533">Slide aktif</span>
					<span style="font-size: 12px; color: #4a4643">Tinggi batang = jumlah slide</span>
				</div>
				<div
					style="position: relative; width: {TW}px; flex-shrink: 0; height: 48px; display: flex; align-items: flex-end; gap: 1px"
				>
					{#each density as d, i (i)}
						<div
							title={d.title}
							style="flex: 1; height: {d.h}px; border-radius: 2px 2px 0 0; background: {d.bg}"
						></div>
					{/each}
				</div>
			</div>

			<div
				style="display: flex; align-items: center; height: 52px; border-bottom: 1px solid #eeebe6"
			>
				<div
					style="position: sticky; left: 0; z-index: 4; background: #ffffff; align-self: stretch; width: var(--tl-name); flex-shrink: 0; display: flex; align-items: center; gap: 8px"
				>
					<button
						type="button"
						onclick={goToday}
						style="height: 30px; padding: 0 12px; border: none; border-radius: 9999px; background: #b33d3d; color: #ffffff; font: inherit; font-size: 12px; font-weight: 800"
						>Ke sekarang</button
					>
					<span style="font-size: 12px; color: #4a4643">Geser untuk cek jam lain</span>
				</div>
				<div style="position: relative; width: {TW}px; flex-shrink: 0; height: 52px">
					{#each ticks as t (t.x)}
						<span
							style="position: absolute; left: {t.x}px; top: 4px; transform: translateX({t.tx}); font-size: 11px; font-weight: 700; color: #6b655e"
							>{t.label}</span
						>
					{/each}
					<input
						type="range"
						min={T0}
						max={T1}
						step="5"
						value={cursor}
						oninput={(e) => (cursor = Number((e.currentTarget as HTMLInputElement).value))}
						aria-label="Jam yang dicek"
						aria-valuetext={hm(cursor)}
						class="tl-range"
						style="position: absolute; left: -8px; width: {TW + 16}px; top: 22px; margin: 0"
					/>
				</div>
			</div>

			<div class="tl-lanes" style="position: relative">
				<div
					aria-hidden="true"
					style="position: absolute; left: var(--tl-name); top: 0; bottom: 0; width: {TW}px; pointer-events: none; z-index: 2"
				>
					{#each zoneBands as zb, i (i)}
						<div
							style="position: absolute; left: {zb.x}px; width: {zb.w}px; top: 0; bottom: 0; background: rgba(234,88,12,0.08); border-top: 3px solid #ea580c; box-sizing: border-box"
						></div>
					{/each}
					{#each prayerLines as p (p.label)}
						<div
							style="position: absolute; left: {p.x}px; top: 0; bottom: 0; width: {p.w}px; background: rgba(179,61,61,0.10); border-left: 1.5px dashed #b33d3d"
						></div>
					{/each}
					{#if isToday && nowMin >= T0 && nowMin <= T1 && cursor !== nowMin}
						<div
							style="position: absolute; left: {X(
								nowMin
							)}px; top: 0; bottom: 0; border-left: 2px solid #b33d3d"
						></div>
					{/if}
					{#if cursor >= T0 && cursor <= T1}
						<div
							style="position: absolute; left: {X(
								cursor
							)}px; top: 0; bottom: 0; border-left: 2px solid #3a3533"
						></div>
						<span
							style="position: absolute; left: {X(
								cursor
							)}px; top: -12px; transform: translateX(-50%); padding: 2px 8px; border-radius: 9999px; background: #3a3533; color: #ffffff; font-size: 11px; font-weight: 800"
							>{hm(cursor)}</span
						>
					{/if}
				</div>

				{#each lanes as l (l.c.id)}
					<div
						style="display: flex; align-items: stretch; height: 58px; border-bottom: 1px solid #f1eee9; background: {l.isSel
							? '#f7f6f3'
							: 'transparent'}; opacity: {l.c.reason ? 0.6 : 1}"
					>
						<button
							type="button"
							onclick={() => select(l.c.id)}
							aria-pressed={l.isSel}
							style="position: sticky; left: 0; z-index: 4; background: {l.isSel
								? '#f7f6f3'
								: '#ffffff'}; width: var(--tl-name); flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding: 0 12px 0 4px; box-sizing: border-box; border: none; font: inherit; text-align: left"
						>
							<span
								style="width: 34px; height: 34px; border-radius: 9px; {tileStyle(
									l.c.reason ? '#ffffff' : l.tile[0],
									l.c.reason ? undefined : l.image
								)}; flex-shrink: 0"
							></span>
							<span style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
								<span style="display: flex; align-items: center; gap: 6px; min-width: 0"
									>{#if l.c.is_priority}<span
											style="flex-shrink: 0; padding: 1px 6px; border-radius: 6px; background: #9a3412; color: #ffffff; font-size: 10px; font-weight: 800; letter-spacing: 0.04em"
											>PRIORITAS</span
										>{/if}<span
										style="font-size: 13px; font-weight: 800; color: #3a3533; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"
										>{l.c.title}</span
									></span
								>
								<span
									style="font-size: 11px; font-weight: 600; color: #4a4643; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"
									>{l.rule}</span
								>
							</span>
						</button>
						<div style="position: relative; width: {TW}px; flex-shrink: 0">
							{#if l.c.reason}
								<span
									style="position: absolute; left: 12px; top: 19px; font-size: 12px; font-weight: 700; color: #6b655e; white-space: nowrap"
									>Tidak tayang hari ini · {l.c.reason}</span
								>
							{/if}
							{#each l.bars as b, i (i)}
								<button
									type="button"
									onclick={() => select(l.c.id)}
									title={b.title}
									style="position: absolute; left: {b.x}px; width: {b.w}px; top: 11px; height: 36px; border-radius: 10px; border: {b.outline}; box-sizing: border-box; background: {b.bg}; color: {b.ink}; opacity: {b.op}; font: inherit; font-size: 12px; font-weight: 800; padding: 0 10px; text-align: left; white-space: nowrap; overflow: hidden"
									>{b.label}</button
								>
							{/each}
						</div>
					</div>
				{/each}

				{#if timeline && data.length === 0}
					<div
						style="display: flex; align-items: center; height: 58px; padding-left: 4px; font-size: 13px; font-weight: 700; color: #6b655e; border-bottom: 1px solid #f1eee9"
					>
						Belum ada konten. Tambahkan dari halaman Konten slide.
					</div>
				{:else if !timeline && loading}
					<div
						style="display: flex; align-items: center; height: 58px; padding-left: 4px; font-size: 13px; font-weight: 700; color: #6b655e; border-bottom: 1px solid #f1eee9"
					>
						Memuat timeline…
					</div>
				{/if}

				<div style="display: flex; align-items: stretch; height: 58px">
					<div
						style="position: sticky; left: 0; z-index: 4; background: #ffffff; width: var(--tl-name); flex-shrink: 0; display: flex; align-items: center; gap: 10px; padding-left: 4px"
					>
						<span
							style="width: 34px; height: 34px; border-radius: 9px; background: #fbebeb; color: #b33d3d; display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; flex-shrink: 0"
							>5'</span
						>
						<span style="display: flex; flex-direction: column; gap: 2px">
							<span style="font-size: 13px; font-weight: 800; color: #3a3533">Layar Adzan</span>
							<span style="font-size: 11px; font-weight: 600; color: #4a4643"
								>Slide berhenti 5 menit</span
							>
						</span>
					</div>
					<div style="position: relative; width: {TW}px; flex-shrink: 0">
						{#each prayerLines as p (p.label)}
							<span
								style="position: absolute; left: {p.x}px; top: 18px; padding: 3px 8px; border-radius: 9999px; background: #b33d3d; color: #ffffff; font-size: 11px; font-weight: 800; white-space: nowrap; transform: translateX(-4px)"
								>{p.label}</span
							>
						{/each}
					</div>
				</div>
			</div>
		</div>
		<div
			style="display: flex; flex-wrap: wrap; gap: 18px; padding: 14px 0 0 4px; font-size: 12px; font-weight: 700; color: #4a4643"
		>
			<span style="display: flex; align-items: center; gap: 8px"
				><span
					style="width: 22px; height: 12px; background: rgba(234,88,12,0.12); border-top: 3px solid #ea580c"
				></span>Zona prioritas: hanya konten prioritas yang tampil</span
			>
			<span style="display: flex; align-items: center; gap: 8px"
				><span
					style="width: 22px; height: 12px; border-radius: 3px; background: repeating-linear-gradient(45deg, #c4b9af 0 3px, #ffffff 3px 6px)"
				></span>Ditahan oleh konten prioritas</span
			>
			<span style="display: flex; align-items: center; gap: 8px"
				><span style="width: 4px; height: 14px; background: #b33d3d"></span>Layar Adzan</span
			>
		</div>
	</section>

	<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: stretch">
		<section
			aria-label="Putaran slide"
			style="flex: 1 1 520px; min-width: 0; background: #ffffff; border-radius: 20px; border: 1px solid #eeebe6; padding: 20px; display: flex; flex-direction: column; gap: 10px"
		>
			<div style="display: flex; justify-content: space-between; align-items: baseline; gap: 12px">
				<h2 style="margin: 0; font-size: 16px; font-weight: 800; color: #3a3533">
					Di layar pukul {hm(cursor)}
				</h2>
				<span style="font-size: 12px; font-weight: 700; color: #4a4643"
					>{cAct.length ? `${cAct.length} slide · ${cLoop} detik sekali putar` : ''}</span
				>
			</div>
			{#if cAdz}
				<div
					style="padding: 14px; border-radius: 12px; background: #fbebeb; color: #9b2c2c; font-size: 14px; font-weight: 800"
				>
					Layar Adzan {PRAYER_LABEL[cAdz]} sedang tampil. Slide berhenti sampai {hm(adzanEnd)}.
				</div>
			{/if}
			{#if cZone && !cAdz}
				<div
					style="padding: 12px 14px; border-radius: 12px; background: #fff7ed; border: 1px solid #fed7aa; display: flex; flex-direction: column; gap: 4px"
				>
					<span style="font-size: 13px; font-weight: 800; color: #9a3412"
						>Mode prioritas aktif sampai {hm(cZone.end)}</span
					>
					<span style="font-size: 12px; font-weight: 600; color: #9a3412"
						>{cHeld.length
							? `Ditahan: ${cHeld.map((c) => c.title).join(', ')}.`
							: 'Tidak ada konten biasa yang tertahan.'}</span
					>
				</div>
			{/if}
			{#if timeline && !cAdz && cAct.length === 0}
				<div
					style="padding: 14px; border-radius: 12px; background: #fff7ed; color: #9a3412; font-size: 13px; font-weight: 700"
				>
					Tidak ada slide. Layar hanya menampilkan jam dan jadwal sholat.
				</div>
			{/if}
			<div style="display: flex; flex-wrap: wrap; gap: 8px">
				{#each cAct as r, i (r.id)}
					<button
						type="button"
						onclick={() => select(r.id)}
						style="display: flex; align-items: center; gap: 10px; padding: 8px 12px 8px 8px; border-radius: 12px; border: 1px solid #eeebe6; background: #f7f6f3; font: inherit; text-align: left"
					>
						<span style="font-size: 12px; font-weight: 800; color: #6b655e; width: 14px"
							>{i + 1}</span
						>
						<span
							style="width: 40px; height: 28px; border-radius: 7px; {tileStyle(
								tileFor(r.id)[0],
								details[r.id]?.images?.[0]?.url
							)}"
						></span>
						<span style="font-size: 13px; font-weight: 800; color: #3a3533">{r.title}</span>
						<span style="font-size: 12px; font-weight: 700; color: #4a4643"
							>{turnSeconds(r)} dtk</span
						>
					</button>
				{/each}
			</div>
			<div
				style="margin-top: 4px; padding-top: 12px; border-top: 1px dashed #e5e2dd; display: flex; flex-direction: column; gap: 6px"
			>
				<span style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: #6b655e"
					>PERUBAHAN BERIKUTNYA</span
				>
				{#each nextEvents as e, i (i)}
					<div style="display: flex; gap: 12px; font-size: 13px">
						<span style="width: 44px; font-weight: 800; color: #3a3533">{e.time}</span><span
							style="font-weight: 600; color: {e.color}">{e.text}</span
						>
					</div>
				{/each}
			</div>
		</section>

		<section
			aria-label="Detail konten"
			style="flex: 1 1 380px; min-width: 0; background: #ffffff; border-radius: 20px; border: 1px solid #eeebe6; padding: 20px; display: flex; flex-direction: column; gap: 12px"
		>
			{#if !selV}
				<div
					style="flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; color: #4a4643; min-height: 180px"
				>
					<span style="font-size: 15px; font-weight: 800; color: #3a3533"
						>Pilih salah satu konten</span
					>
					<span style="font-size: 13px"
						>Klik nama atau batangnya untuk melihat aturan dan perkiraan waktu tayang.</span
					>
				</div>
			{:else}
				<div style="display: flex; gap: 14px; align-items: center">
					<span
						style="width: 72px; height: 48px; border-radius: 10px; {tileStyle(
							selV.tile,
							selV.image
						)}; flex-shrink: 0"
					></span>
					<div style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
						<h2 style="margin: 0; font-size: 16px; font-weight: 800; color: #3a3533">
							{selV.title}
						</h2>
						<span style="font-size: 12px; font-weight: 700; color: #4a4643">{selV.dur}</span>
					</div>
				</div>
				<p style="margin: 0; font-size: 13px; line-height: 1.5; color: #4a4643">{selV.rule}</p>
				<button
					type="button"
					onclick={togglePrio}
					disabled={savingPrio}
					role="switch"
					aria-checked={selV.prio}
					style="display: flex; align-items: center; gap: 12px; padding: 12px; border-radius: 12px; border: 1.5px solid {selV.prio
						? '#ea580c'
						: '#e5e2dd'}; background: {selV.prio
						? '#fff7ed'
						: '#ffffff'}; font: inherit; text-align: left"
				>
					<span
						style="width: 40px; height: 24px; border-radius: 9999px; background: {selV.prio
							? '#ea580c'
							: '#c4b9af'}; position: relative; flex-shrink: 0"
						><span
							style="position: absolute; top: 3px; left: {selV.prio
								? 19
								: 3}px; width: 18px; height: 18px; border-radius: 9999px; background: #ffffff; box-shadow: 0 1px 2px rgba(0,0,0,0.2)"
						></span></span
					>
					<span style="display: flex; flex-direction: column; gap: 2px">
						<span style="font-size: 13px; font-weight: 800; color: #3a3533"
							>Prioritas: tampil sendiri</span
						>
						<span style="font-size: 12px; color: #4a4643"
							>Selama jendela tayangnya, konten biasa ditahan dulu.</span
						>
					</span>
				</button>
				{#if selV.note}
					<div
						style="padding: 10px 12px; border-radius: 10px; background: {selV.noteBg}; color: {selV.noteFg}; font-size: 12px; font-weight: 700; line-height: 1.45"
					>
						{selV.note}
					</div>
				{/if}
				<div style="display: flex; gap: 10px">
					<div
						style="flex: 1; padding: 12px; border-radius: 12px; background: #f7f6f3; display: flex; flex-direction: column; gap: 2px"
					>
						<span style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: #6b655e"
							>JENDELA TAYANG</span
						>
						<span style="font-size: 14px; font-weight: 800; color: #3a3533">{selV.windows}</span>
					</div>
					<div
						style="flex: 1; padding: 12px; border-radius: 12px; background: #f7f6f3; display: flex; flex-direction: column; gap: 2px"
					>
						<span style="font-size: 11px; font-weight: 800; letter-spacing: 0.06em; color: #6b655e"
							>PERKIRAAN DI LAYAR</span
						>
						<span style="font-size: 14px; font-weight: 800; color: #3a3533">{selV.airtime}</span>
					</div>
				</div>
				<div style="display: flex; gap: 10px; margin-top: auto">
					<a
						href="{resolve('/admin/contents')}?ubah={sel?.id}"
						style="flex: 1; height: 44px; display: flex; align-items: center; justify-content: center; border-radius: 12px; background: #4a4643; color: #ffffff; font-size: 14px; font-weight: 800; text-decoration: none"
						>Ubah jadwal</a
					>
					<button
						type="button"
						onclick={() => select(null)}
						style="height: 44px; padding: 0 16px; border: 1.5px solid #e5e2dd; border-radius: 12px; background: #ffffff; color: #3a3533; font: inherit; font-size: 14px; font-weight: 700"
						>Tutup</button
					>
				</div>
			{/if}
		</section>
	</div>
</div>

<Toast message={toast} />

<style>
	.tl-page {
		--tl-name: 250px;
		display: flex;
		flex-direction: column;
		gap: 20px;
		min-width: 0;
		color: #3a3533;
	}
	.tl-header {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: flex-end;
		gap: 16px;
	}
	.tl-week {
		display: grid;
		grid-template-columns: repeat(7, minmax(0, 1fr));
		gap: 8px;
	}
	/* Prototipe memakai box-sizing bawaan browser (content-box); preflight Tailwind
	   mengubahnya jadi border-box sehingga tinggi jalur bergeser 1px per baris. */
	.tl-page,
	.tl-page :global(*) {
		box-sizing: revert;
	}
	.tl-page :global(input) {
		padding: revert;
	}
	.tl-range {
		accent-color: #3a3533;
		cursor: pointer;
	}
	.tl-page :global(button) {
		cursor: pointer;
	}
	/* Baris selebar isinya supaya kolom nama (sticky) tetap menempel saat digeser sampai ujung. */
	.tl-scroll > :global(*),
	.tl-lanes > :global(*) {
		min-width: max-content;
	}
	/* Layar kecil: strip minggu digeser ke samping, bukan halaman; kolom nama lebih sempit. */
	@media (max-width: 760px) {
		.tl-page {
			--tl-name: 160px;
		}
		.tl-week {
			grid-template-columns: repeat(7, minmax(92px, 1fr));
			overflow-x: auto;
			padding-bottom: 2px;
		}
	}
</style>
