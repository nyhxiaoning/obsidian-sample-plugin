import { FuzzySuggestModal, TFile } from 'obsidian';
import { filterClassificationFiles } from '../../classification/classification-workflow';

export class MarkdownFilePicker extends FuzzySuggestModal<TFile> {
	private readonly files: TFile[];

	constructor(
		app: ConstructorParameters<typeof FuzzySuggestModal<TFile>>[0],
		private readonly onChoose: (file: TFile) => void,
	) {
		super(app);
		const visible = new Set(filterClassificationFiles(app.vault.getMarkdownFiles().map((file) => file.path), ''));
		this.files = app.vault.getMarkdownFiles().filter((file) => visible.has(file.path));
	}

	getItems(): TFile[] {
		return this.files;
	}

	getItemText(file: TFile): string {
		return file.path;
	}

	onChooseItem(file: TFile): void {
		this.onChoose(file);
	}
}
