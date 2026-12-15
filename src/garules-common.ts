export type JSONPrimitive = null | boolean | number | string;
export type JSONType = JSONPrimitive | JSONType[] | { [key: string]: JSONType };

export const compareStrings = new Intl.Collator().compare;

export const LINTER_CODES: Record<string, string> = {
    "ACL001": "Missing memo",
    "ACL101": "C: use 'newRec', not 'rec'",
    "ACL201": "Permission allowed to *",
    "ACL202": "R/D: name 'newRec' is not defined",
    "ACL203": "U: checks 'newRec' but not 'rec'",
    "ACL204": "Unnecessary rule: a more generic rule exists (col *)" ,
    "ACL205": "Unnecessary rule: a more generic rule exists (table *)",
    "ACL206": "Unnecessary rule: an identical rule exists",
    "ACL207": "Unnecessary rule: an opposite rule exists",
};

export type LinterCode = keyof typeof LINTER_CODES;

/** Node type TODO: use keyof */
type UnaryNodeType =
    | "Not"
    | "Const"
    | "Name"
    | "Attr"
    | "Comment";
const UNARY_NODE_TYPES = new Set<string>(["Not", "Const", "Name", "Attr", "Comment"]);

type BinaryNodeType =
    "Add"
    | "Sub"
    | "Mult"
    | "Div"
    | "Mod"
    | "Eq"
    | "NotEq"
    | "Lt"
    | "LtE"
    | "Gt"
    | "GtE"
    | "Is"
    | "IsNot"
    | "In"
    | "NotIn";
const BINARY_NODE_TYPES = new Set<string>(["Add", "Sub", "Mult", "Div", "Mod", "Eq", "NotEq", "Lt", "LtE", "Gt", "GtE", "Is", "IsNot", "In", "NotIn"]);

type NaryNodeType =
    "And"
    | "Or"
    | "List";
const NARY_NODE_TYPES = new Set<string>(["And", "Or", "List"]);


export type NodeType = UnaryNodeType | BinaryNodeType | NaryNodeType;

const NODE_TYPES = new Set<string>([...UNARY_NODE_TYPES, ...BINARY_NODE_TYPES, ...NARY_NODE_TYPES]);

export function isNodeType(s: unknown): s is NodeType {
    return typeof s === "string" && NODE_TYPES.has(s);
}

/** Raw node */
export class RawNode {
    nodeType: NodeType;
    children: Array<RawNodeOrPrimitive>;

    constructor(nodeType: NodeType, children: Array<RawNodeOrPrimitive>) {
        this.nodeType = nodeType;
        this.children = children;
    }

    assertUnary() {
        if (this.children.length !== 1) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }

    assertBinary() {
        if (this.children.length !== 2) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }
}

export type RawNodeOrPrimitive = RawNode | JSONPrimitive;

/** GAR Node */
export class UnaryNode {
    nodeType: UnaryNodeType;
    child: NodeOrLeaf;

    constructor(nodeType: UnaryNodeType, child: NodeOrLeaf) {
        this.nodeType = nodeType;
        this.child = child;
    }
}

export class BinaryNode {
    nodeType: BinaryNodeType;
    child1: NodeOrLeaf;
    child2: NodeOrLeaf;

    constructor(nodeType: BinaryNodeType, child1: NodeOrLeaf, child2: NodeOrLeaf) {
        this.nodeType = nodeType;
        this.child1 = child1;
        this.child2 = child2;
    }
}

export class NaryNode {
    nodeType: NaryNodeType;
    children: Array<NaryNodeOrLeaf>;

    constructor(nodeType: NaryNodeType, children: Array<NaryNodeOrLeaf>) {
        this.nodeType = nodeType;
        this.children = children;
    }
}

type Node = UnaryNode | BinaryNode | NaryNode;

/** Everything that is not a And/Or/Not node */
export interface Leaf {
    value: string;
    objDeps: Set<string>;
    node: RawNodeOrPrimitive; // the underlying node
}

type NodeOrLeaf = Node | Leaf;
export type NaryNodeOrLeaf = NaryNode | Leaf;

export function isLeaf(node: NodeOrLeaf | FinalNodeOrLeaf): node is Leaf {
    return "value" in node;
} // https://github.com/gristlabs/grist-core/blob/main/sandbox/grist/predicate_formula.py#L18


/** After an expand / reduce + a split of or */
export class FinalNode {
    nodeType: "And";
    children: Leaf[];

    constructor(nodeType: "And", children: Leaf[]) {
        this.nodeType = nodeType;
        this.children = children;
    }
}

export type FinalNodeOrLeaf = FinalNode | Leaf;


export class OneColResource {
    tableId: string;
    colId: string;

    constructor(tableId: string, colId: string) {
        this.tableId = tableId;
        this.colId = colId;
    }

    static compareTable(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static compareCol(a: string, b: string): number {
        return this.#compare(a, b);
    }

    static #compare(a: string, b: string): number {
        if (a === b) {
            return 0;
        }
        if (b === "*") {  // "*" is always greatest, so a < b
            return -1;
        }
        if (a === "*") {   // "*" is always greatest, so a > b
            return 1;
        }
        return a < b ? -1 : 1;
    }
}

export type CrudLitteral = "C" | "R" | "U" | "D" | "S";

export function isCrudLitteral(ch: string): ch is CrudLitteral {
    return ["C", "R", "U", "D", "S"].includes(ch);
}

export class Permission {
    private static pool = new Map<CrudLitteral, Map<boolean, Permission>>();
    readonly code: CrudLitteral;
    readonly value: boolean;

    private constructor(code: CrudLitteral, value: boolean) {
        this.code = code;
        this.value = value;
    }

    static of(code: CrudLitteral, value: boolean): Permission {
        let instanceByValue = this.pool.get(code);
        if (instanceByValue === undefined) {
            instanceByValue = new Map<boolean, Permission>();
            this.pool.set(code, instanceByValue);
        }

        let instance = instanceByValue.get(value);
        if (instance === undefined) {
            instance = new Permission(code, value);
            instanceByValue.set(value, instance);
        }
        return instance;
    }

    static cmp(p1: Permission, p2: Permission) {
        const compareBooleans = (a: boolean, b: boolean) => Number(a) - Number(b);
        let c = compareStrings(p1.code, p2.code);
        if (c == 0) {
            return compareBooleans(p1.value, p2.value);
        } else {
            return c;
        }
    }
}



/** Represents an atomic rule */
export class AtomicRule {
    users: Leaf[];
    permission: Permission;
    resource: OneColResource;
    recs: Leaf[];
    memo: string;
    pos: number;
    linterCodes: Set<LinterCode>;

    constructor(users: Leaf[], permission: Permission, resource: OneColResource, recs: Leaf[], memo: string, pos: number, linterCodes: Set<LinterCode> = new Set()) {
        this.users = users;
        this.recs = recs;
        this.resource = resource;
        this.permission = permission;
        this.memo = memo;
        this.pos = pos;
        this.linterCodes = linterCodes;
    }

    static compare(a: AtomicRule, b: AtomicRule): number {
        const cmpTable = OneColResource.compareTable(a.resource.tableId, b.resource.tableId);
        if (cmpTable !== 0) {
            return cmpTable;
        }

        const cmpCol = OneColResource.compareCol(a.resource.colId, b.resource.colId);
        if (cmpCol !== 0) {
            return cmpCol;
        }

        return 0;
    }

    hasSameUsers(other: AtomicRule): boolean {
        return this.users.length === other.users.length && this.users.every((u, i) => u.value === other.users[i].value);
    }

    hasSameRecs(other: AtomicRule): boolean {
        return this.recs.length === other.recs.length && this.recs.every((u, i) => u.value === other.recs[i].value);
    }

    get sortedLinterCodes(): string[] {
        return Array.from(this.linterCodes).sort(compareStrings);
    }
}

export const ALLOWED = "✅";
export const FORBIDDEN = "❌";

/** Represents a Grist rule */
export class ACLRule {
    resource: Resource;
    node: NaryNodeOrLeaf;
    permissions: Set<Permission>;
    memo: string;
    pos: number;
    linterCodes: Set<LinterCode>;

    constructor(resource: Resource, node: NaryNodeOrLeaf, permissions: Set<Permission>, memo: string, pos: number, linterCodes: Set<LinterCode> = new Set()) {
        this.resource = resource;
        this.node = node;
        this.permissions = permissions;
        this.memo = memo;
        this.pos = pos;
        this.linterCodes = linterCodes;
    }
}


export class Resource {
    tableId: string;
    colIds: string[];

    constructor(tableId: string, colIds: string[]) {
        this.tableId = tableId;
        this.colIds = colIds;
    }
}

