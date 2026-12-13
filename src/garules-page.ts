import {AtomicRule, compareStrings} from "./garules-common";
import {RowsFactory} from "./grist-atomic-rules";

type Filters = {
    user: ColumnFilter,
    action: ColumnFilter,
    table: ColumnFilter,
    column: ColumnFilter,
    expression: ColumnFilter,
    status: ColumnFilter,
    memo: ColumnFilter,
    linter: ColumnFilter,
}

type ColName = "user"
    | "action"
    | "table"
    | "column"
    | "expression"
    | "status"
    | "memo"
    | "linter"

type ColumnFilter = {
    values: string[];
    chosen: Set<string>;
    locked: Set<string>;
}

export class GARHTMLPageHandler {
    private doc: HTMLDocument;
    private table: HTMLTableElement;
    private tableBody: HTMLTableSectionElement;
    atomicRules: AtomicRule[];
    private filters: Partial<Filters>;

    constructor(doc: HTMLDocument, atomicRules: AtomicRule[]) {
        this.doc = doc;
        this.table = doc.getElementById("atomic-rules-table") as HTMLTableElement;
        this.tableBody = doc.querySelector('tbody') as HTMLTableSectionElement;
        this.atomicRules = atomicRules;
        this.filters = {};
    }

    showSummary() {
        const summaryParagraph = document.getElementById('rules-count') as HTMLParagraphElement;
        const count = this.atomicRules.length;

        let text;
        switch (count) {
            case 0:
                text = "No atomic rule found.";
                break;
            case 1:
                text = "One atomic rule found.";
                break;
            default:
                text = `${count} atomic rules found.`;
        }
        summaryParagraph.textContent = text;
        // TODO: add notice, warning and severe
    }

    addRulesToTable() {
        const exporter = new RowsFactory();
        const rowsWithHeader = exporter.atomicRulesToCSVRows(this.atomicRules);

        const template = this.doc.getElementById('acl-row-tpl') as HTMLTemplateElement;

        const children: HTMLTableRowElement[] = [];
        for (let row of rowsWithHeader.slice(1)) {
            const clone = template.content.cloneNode(true) as HTMLTableRowElement;
            ["user", "action", "table", "column", "expression", "status", "memo", "linter"].forEach(
                (key, index) => {
                    const cell = clone.querySelector(`[data-field="${key}"]`) as HTMLTableCellElement;
                    cell.textContent = row[index + 1];
                }
            );
            children.push(clone);
        }
        this.tableBody.replaceChildren(...children);
    }

    addFilters() {
        this.table.querySelectorAll("thead th[data-filter]").forEach((th) => {
            this.buildFilter(th as HTMLTableCellElement);
        });
        this.applyFilters();
    }

    buildFilter(th: HTMLTableCellElement) {
        switch (th.dataset.filter) {
            case "user":
                this.buildUserFilter(th);
                break;
            case "action":
                // this.buildActionFilter(th);
                break;
            case "permission":
                // this.builderPermissionFilter(th);
                break;
            default:
                break;
        }
    }

    buildUserFilter(th: HTMLTableCellElement) {
        // called once
        const valuesSet = new Set<string>();
        this.atomicRules.forEach((atomicRule) => {
            const users = atomicRule.users;
            users.forEach((leaf) => { valuesSet.add(leaf.value)} );
        });
        const values = [...valuesSet].sort(compareStrings);

        const locked = new Set<string>(["*"]);
        const chosen = new Set<string>([...values, "*"]);
        const userFilter: ColumnFilter = {
            values: values,
            chosen: chosen,
            locked: locked,
        };
        this.filters.user = userFilter;
        this.addElements(th, userFilter);
    }

    addElements(th: HTMLTableCellElement, columnFilter: ColumnFilter) {
        const wrap = this.doc.createElement("div");
        wrap.className = "col-head";
        wrap.append(th.textContent.trim());
        th.textContent = "";

        const details = this.doc.createElement("details");
        details.className = "filter";

        const summary = this.doc.createElement("summary");
        summary.textContent = "Filter";

        const menu = this.doc.createElement("div");
        menu.className = "menu";

        const actions = this.doc.createElement("div");
        actions.className = "menu-actions";

        const allBtn = this.doc.createElement("button");
        allBtn.type = "button";
        allBtn.textContent = "All";

        const clearBtn = this.doc.createElement("button");
        clearBtn.type = "button";
        clearBtn.textContent = "Clear";

        actions.append(allBtn, clearBtn);
        menu.append(actions);

        /** Sync the badge */
        function syncBadge(){
            const count = columnFilter.chosen.size;
            if (count > 0) {
                summary.textContent = `Filter (${count})`;
            } else {
                summary.textContent = "Filter";
            }
            details.dataset.active = String(count);
        }

        /** Add checkboxes */
        const doc = this.doc;
        const handler = this;
        const checkboxes = columnFilter.values.map((val) => {
            const isLocked = columnFilter.locked.has(val);

            const input = doc.createElement("input");
            input.type = "checkbox";
            input.value = val;
            input.checked = true; // isLocked
            input.disabled = isLocked;
            input.addEventListener("change", () => {
                if (isLocked) {
                    input.checked = true;
                    return;
                }
                input.checked ? columnFilter.chosen.add(val) : columnFilter.chosen.delete(val);
                syncBadge();
                handler.applyFilters();
            });

            const label = doc.createElement("label");
            label.append(input, val);
            menu.append(label);
            return input;
        });

        /** Buttons events */
        allBtn.addEventListener("click", () => {
            columnFilter.chosen.clear();
            for (const cb of checkboxes) {
                cb.checked = true;
                columnFilter.chosen.add(cb.value);
            }
            syncBadge();
            handler.applyFilters();
        });

        clearBtn.addEventListener("click", () => {
            columnFilter.chosen.clear();
            for (const cb of checkboxes) {
                const keep = columnFilter.locked.has(cb.value);
                cb.checked = keep;
                if (keep) {
                    columnFilter.chosen.add(cb.value);
                }
            }
            syncBadge();
            handler.applyFilters();
        });

        details.append(summary, menu);
        wrap.append(details);
        th.append(wrap);
        syncBadge();
    }

    applyFilters() {
        const htmlRows = [...this.table.tBodies[0].rows];
        const rulesMatcher = new RulesMatcher(this.filters);
        this.atomicRules.forEach((rule, index) => {
            const htmlRow = htmlRows[index];
            const visible = rulesMatcher.match(rule);
            htmlRow.hidden = !visible;
        });
    }
}

class RulesMatcher {
    filters: Partial<Filters>;

    constructor(filters: Partial<Filters>) {
        this.filters = filters;
    }

    match(rule: AtomicRule): boolean {
        const userFilter = this.filters.user;
        if (userFilter !== undefined) {
            console.log(userFilter);
            let users = rule.users.map((u) => u.value);
            console.log([...userFilter.chosen], users);
            let m = users.some((u) => userFilter.chosen.has(u));
            if (!m) {
                return false;
            }
        }

        return true;
    }
}