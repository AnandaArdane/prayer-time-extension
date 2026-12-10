import { prisma } from '$lib/server/prisma';
import { imageResponse, parseId } from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents/:id/file — gambar pertama grup (kompatibel dengan klien lama).
export const GET: RequestHandler = async ({ params }) => {
	const id = parseId(params.id);
	if (id === null) return json({ message: 'Content not found' }, { status: 404 });
	try {
		const image = await prisma.content_image.findFirst({
			where: { content_id: id },
			orderBy: [{ order_index: 'asc' }, { id: 'asc' }]
		});
		if (!image) return json({ message: 'File not found' }, { status: 404 });
		return await imageResponse(image.file_key);
	} catch (error) {
		console.error('Error retrieving file:', error);
		return json({ message: 'File not found' }, { status: 404 });
	}
};
