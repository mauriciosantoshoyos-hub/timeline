import pdfmake from 'pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import type { PdfRenderer } from '../../services/deps';

pdfmake.setFonts({
	Helvetica: {
		normal: 'Helvetica',
		bold: 'Helvetica-Bold',
		italics: 'Helvetica-Oblique',
		bolditalics: 'Helvetica-BoldOblique'
	}
});
// The document never references files or URLs, so deny all access to either.
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy(() => false);

export const renderPdf: PdfRenderer = async (doc) => {
	const buffer = await pdfmake.createPdf(doc as unknown as TDocumentDefinitions).getBuffer();
	return new Uint8Array(buffer);
};
