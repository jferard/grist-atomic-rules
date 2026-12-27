export type JSONPrimitive = null | boolean | number | string;
export type JSONType = JSONPrimitive | JSONType[] | { [key: string]: JSONType };

export function isJSONPrimitive(jsonValue: unknown): jsonValue is JSONPrimitive {
    return jsonValue === null || typeof jsonValue === "boolean" ||
        typeof jsonValue === "number" || typeof jsonValue === "string";
}

export const compareStrings = new Intl.Collator().compare;

const NODE_TYPES = [
    "Not", "Const", "Name", "Attr", "Comment",
    "Add", "Sub", "Mult", "Div", "Mod", "Eq", "NotEq", "Lt", "LtE", "Gt", "GtE", "Is", "IsNot", "In", "NotIn",
    "And", "Or", "List",
] as const;

export type NodeTypeCode = typeof NODE_TYPES[number];

type Arity = "1"|"2"|"N"

class NodeType {
    code: NodeTypeCode;
    arity: Arity;
    priority: number;
    operator: string | null;

    private constructor(code: NodeTypeCode, arity: Arity, priority: number, operator: string | null = null) {
        this.code = code;
        this.arity = arity;
        this.priority = priority;
        this.operator = operator;
    }

    static unary(code: NodeTypeCode, priority: number, operator: string | null = null): UnaryNodeType {
        return new NodeType(code, "1", priority, operator) as UnaryNodeType;
    }

    static binary(code: NodeTypeCode, priority: number, operator: string | null = null): BinaryNodeType {
        return new NodeType(code, "2", priority, operator) as BinaryNodeType;
    }

    static nary(code: NodeTypeCode, priority: number, operator: string | null = null): NaryNodeType {
        return new NodeType(code, "N", priority, operator) as NaryNodeType;
    }
}

export const commentNodeType = NodeType.unary("Comment", 0);
export const constNodeType = NodeType.unary("Const", 0);
export const nameNodeType = NodeType.unary("Name", 0);
export const listNodeType = NodeType.nary("List", 0);
export const attrNodeType = NodeType.binary("Attr", 0.5);
export const modNodeType = NodeType.binary("Mod", 1, "%");
export const multNodeType = NodeType.binary("Mult", 1, "*");
export const divNodeType = NodeType.binary("Div", 1, "/");
export const addNodeType = NodeType.binary("Add", 2, "+");
export const subNodeType = NodeType.binary("Sub", 2, "-");
export const inNodeType = NodeType.binary("In", 4, "in");
export const isNodeType = NodeType.binary("Is", 4, "is");
export const notInNodeType = NodeType.binary("NotIn", 4, "not in");
export const isNotNodeType = NodeType.binary("IsNot", 4, "is not");
export const ltNodeType = NodeType.binary("Lt", 4, "<");
export const ltENodeType = NodeType.binary("LtE", 4, "<=");
export const gtNodeType = NodeType.binary("Gt", 4, ">");
export const gtENodeType = NodeType.binary("GtE", 4, ">=");
export const eqNodeType = NodeType.binary("Eq", 4, "==");
export const notEqNodeType = NodeType.binary("NotEq", 4, "!=");
export const notNodeType = NodeType.unary("Not",  10, "not");
export const andNodeType = NodeType.nary("And",  20, "and") as NaryNodeType;
export const orNodeType = NodeType.nary("Or",  30, "or") as NaryNodeType;

const nodeTypeByCode: Record<NodeTypeCode, NodeType> = {
    Attr: attrNodeType,
    Comment: commentNodeType,
    Const: constNodeType,
    List: listNodeType,
    Name: nameNodeType,

    Mod: modNodeType,
    Mult: multNodeType,
    Div: divNodeType,

    Add: addNodeType,
    Sub: subNodeType,

    In: inNodeType,
    Is: isNodeType,
    NotIn: notInNodeType,
    IsNot: isNotNodeType,
    Lt: ltNodeType,
    LtE: ltENodeType,
    Gt: gtNodeType,
    GtE: gtENodeType,
    Eq: eqNodeType,
    NotEq: notEqNodeType,

    Not: notNodeType,

    And: andNodeType,

    Or: orNodeType,
};

export function isNodeTypeCode(s: unknown): s is NodeTypeCode {
    return typeof s === "string" && (NODE_TYPES as readonly string[]).includes(s);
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
        if (!(this.nodeType.arity === "1" && this.children.length === 1)) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }

    assertBinary() {
        if (!(this.nodeType.arity === "2" && this.children.length === 2)) {
            throw new Error(`${this.nodeType} node must have exactly one child`);
        }
    }

    static of(code: NodeTypeCode, children: Array<RawNodeOrPrimitive>): RawNode {
        return new RawNode(nodeTypeByCode[code], children);
    }

    hasPriorityOver(child: RawNodeOrPrimitive): boolean {
        if (isJSONPrimitive(child)) {
            return false;
        } else {
            return this.nodeType.priority < child.nodeType.priority;
        }
    }

}

export type RawNodeOrPrimitive = RawNode | JSONPrimitive;

export type UnaryNodeType = NodeType & {arity : "1"}
export type BinaryNodeType = NodeType & {arity : "2"}
export type NaryNodeType = NodeType & {arity : "N"}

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

export function leavesToExpression(leaves: Leaf[]): string {
    if (leaves.length > 0) {
        return leaves.map((leaf) => leaf.value).join(" and ");
    } else {
        return "*";
    }
}


export function asFinal(node: NaryNode | FinalNode | Leaf): FinalNodeOrLeaf {
    if (isLeaf(node) || node instanceof FinalNode) {
        return node;
    } else if (node.nodeType === andNodeType && node.children.every((c) => isLeaf(c))) {
            return new FinalNode(node.children);
    } else {
        console.error(node);
        throw new Error(`Shoud be final or leaf: ${node}`);
    }
}


/** After an expand / reduce + a split of or */
export class FinalNode {
    children: Leaf[];

    constructor(children: Leaf[]) {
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

export function cmpCrudLitteral(c1: CrudLitteral, c2: CrudLitteral) {
    return "CRUDS".indexOf(c1) - "CRUDS".indexOf(c2);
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

    static summary(permissions: Set<Permission>) {
        const valueByCode = new Map<string, boolean>();
        permissions.forEach(p => {
            valueByCode.set(p.code, p.value);
        });

        const L = [];
        for (const ch of ["C", "R", "U", "D", "S"]) {
            const v = valueByCode.get(ch);
            if (v === undefined) {
                L.push("__");
            } else {
                L.push(v ? "+" : "-");
                L.push(ch);
            }
        }
        return L.join("");
    }
}


function cmpLeaves(leaves1: Leaf[], leaves2: Leaf[]) {
    for (const [index, leaf1] of leaves1.entries()) {
       if (index >= leaves2.length) {
           return -1;
       }
       const leaf2 = leaves2[index];
       const cmp = compareStrings(leaf1.value, leaf2.value);
       if (cmp != 0) {
           return cmp;
       }
    }
    return leaves2.length - leaves1.length;
}

/** Represents an atomic rule */
export class AtomicRule {
    users: Leaf[];
    permission: Permission;
    resource: OneColResource;
    recs: Leaf[];
    parentRule: ACLRule;
    lintResults: Set<LintResult>; // TODO : keep separate from parent linterCodes

    constructor(
        users: Leaf[], permission: Permission, resource: OneColResource, recs: Leaf[],
        parentRule: ACLRule, lintResults: Set<LintResult> = new Set()
    ) {
        this.users = users;
        this.recs = recs;
        this.resource = resource;
        this.permission = permission;
        this.parentRule = parentRule;
        this.lintResults = lintResults;
    }

    get memo(): string {
        return this.parentRule.memo;
    }

    get rulePos(): number {
        return this.parentRule.rulePos;
    }

    get recsValue(): string {
        return leavesToExpression(this.recs);
    }

    get usersValue(): string {
        return leavesToExpression(this.users);
    }

    get tableId(): string {
        return this.resource.tableId;
    }

    get colId(): string {
        return this.resource.colId;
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

        const cmpPos = a.rulePos - b.rulePos;
        if (cmpPos !== 0) {
            return cmpPos;
        }

        const cmpUser = cmpLeaves(a.users, b.users);
        if (cmpUser !== 0) {
            return cmpUser;
        }

        return cmpCrudLitteral(a.permission.code, b.permission.code);
    }

    hasSameUsers(other: AtomicRule): boolean {
        return this.users.length === other.users.length && this.users.every((u, i) => u.value === other.users[i].value);
    }

    hasSameRecs(other: AtomicRule): boolean {
        return this.recs.length === other.recs.length && this.recs.every((u, i) => u.value === other.recs[i].value);
    }

    get sortedLintCodes(): string[] {
        return [...new Set([...this.lintResults].map((r) => r.code))].sort(compareStrings);
    }

    get sortedLintResults(): LintResult[] {
        return [...this.lintResults].sort(LintResult.cmpResults);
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
    rulePos: number;
    aclFormula: string;
    lintResults: Set<LintResult>;

    constructor(resource: Resource, node: NaryNodeOrLeaf, permissions: Set<Permission>, memo: string, rulePos: number, aclFormula: string, lintResults: Set<LintResult> = new Set()) {
        this.resource = resource;
        this.node = node;
        this.permissions = permissions;
        this.memo = memo;
        this.rulePos = rulePos;
        this.aclFormula = aclFormula;
        this.lintResults = lintResults;
    }

    summary(): string {
        return `${this.resource.summary()}/${this.aclFormula}/${Permission.summary(this.permissions)}`;
    }

    get sortedLintCodes(): string[] {
        return [...new Set([...this.lintResults].map((r) => r.code))].sort(compareStrings);
    }
}


export class Resource {
    tableId: string;
    colIds: string[];

    constructor(tableId: string, colIds: string[]) {
        this.tableId = tableId;
        this.colIds = colIds;
    }

    summary(): string {
        return `${this.tableId}[${this.colIds.join("|")}]`;
    }
}

export class LintResult {
    lint: Lint;
    vars?: object;

    constructor(lint: Lint, vars?: object) {
        this.lint = lint;
        this.vars = vars;
    }

    get code(): string {
        return this.lint.code;
    }

    get message(): string {
        let text = this.lint.messageTemplate;
        if (this.vars) {
            for (const [k, v] of Object.entries(this.vars)) {
                text = text.replaceAll(`{{${k}}}`, String(v));
            }
        }
        return text;
    }

    static cmpResults(a: LintResult, b: LintResult): number {
        const cmpCode = compareStrings(a.code, b.code);
        if (cmpCode != 0) {
            return cmpCode;
        }
        const a_keys = a.vars === undefined ? [] : Object.keys(a.vars);
        const b_keys = b.vars === undefined ? [] : Object.keys(b.vars);
        for (const [i, k] of a_keys.entries()) {
            const cmpVar = compareStrings(k, b_keys[i]);
            if (cmpVar !== 0) {
                return cmpVar;
            }
        }
        return 0
    }
}

export interface Lint {
    code: string;
    level: "info" | "warning" | "severe";
    messageTemplate: string;
}

export function getOrDefault<K, V>(m: Map<K, V>, key: K, create: (k: K) => V): V {
    let value = m.get(key);
    if (value === undefined) {
        value = create(key);
        m.set(key, value);
    }
    return value;
}

export function assertNever(value: never): never {
    throw new Error(`Unhandled discriminated union member: ${JSON.stringify(value)}`);
}

export function rawAttr(obj: string, ...cols: string[]): RawNode {
    let node = RawNode.of("Name", [obj]);
    for (const col of cols) {
        node = RawNode.of("Attr", [node, col]);
    }
    return node;
}

export function rawConst(v: JSONPrimitive): RawNode {
    return RawNode.of("Const", [v])
}

export function rawName(v: JSONPrimitive): RawNode {
    return RawNode.of("Name", [v])
}