import { redirect } from '@sveltejs/kit';

// /admin langsung membuka halaman Konten slide.
export function load() {
	redirect(307, '/admin/contents');
}
