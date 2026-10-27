import pdfmake from 'pdfmake';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import type { PdfRenderer } from '../../services/deps';

const HELVETICA = {
	normal: 'Helvetica',
	bold: 'Helvetica-Bold',
	italics: 'Helvetica-Oblique',
	bolditalics: 'Helvetica-BoldOblique'
};
const STANDARD_FONTS = new Set(Object.values(HELVETICA));

pdfmake.setFonts({ Helvetica: HELVETICA });
// pdfmake looks up standard fonts as local names; nothing else may be read from disk or the network.
const isStandardFont = (path: string): boolean => STANDARD_FONTS.has(path);
pdfmake.setUrlAccessPolicy(isStandardFont);
pdfmake.setLocalAccessPolicy(isStandardFont);

export const renderPdf: PdfRenderer = async (doc) => {
	const buffer = await pdfmake.createPdf(doc as unknown as TDocumentDefinitions).getBuffer();
	return new Uint8Array(buffer);
};
