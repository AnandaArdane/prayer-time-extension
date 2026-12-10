import { prisma } from '$lib/server/prisma';
import { imageResponse, parseId } from '$lib/server/contents';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// GET /api/contents/:id/images/:imageId/file — satu gambar dari grup.
export const GET: RequestHandler = async ({ params }) => {
	const id = parseId(params.id);
	const imageId = parseId(params.imageId);
	if (id === null || imageId === null) return json({ message: 'File not found' }, { status: 404 });
	try {
		const image = await prisma.content_image.findFirst({ where: { id: imageId, content_id: id } });
		if (!image) return json({ message: 'File not found' }, { status: 404 });
		return await imageResponse(image.file_key);
	} catch (error) {
		console.error('Error retrieving file:', error);
		return json({ message: 'File not found' }, { status: 404 });
	}
};
