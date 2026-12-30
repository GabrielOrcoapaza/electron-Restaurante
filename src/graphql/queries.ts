import { gql } from "@apollo/client";

export const GET_ALL_COMPANIES = gql`
    query GetAllCompanies {
        allCompanies {
            id
            ruc
            denomination
            commercialName
            address
            isActive
            logo
            logoBase64
        }
    }
`;

export const GET_COMPANIES_FOR_CARTA_DIGITAL = gql`
    query GetCompaniesForCartaDigital {
        allCompanies {
            id
            ruc
            denomination
            commercialName
            address
            isActive
            logo
            logoBase64
            branches {
                id
                name
                categories {
                    id
                    name
                    alias
                    showInMenu
                    icon
                    color
                    isActive
                    subcategories {
                        id
                        name
                        products {
                            id
                            name
                            description
                            salePrice
                            image
                            imageBase64
                        }
                    }
                }
            }
        }
    }
`;
export const GET_COMPANY_FOR_CARTA = gql`
    query GetCompanyForCarta($companyId: ID!) {
        companyById(id: $companyId) {
            id
            ruc
            denomination
            commercialName
            logo
            logoBase64
            branches {
                id
                name
                address
                categories {
                    id
                    name
                    alias
                    showInMenu
                    subcategories {
                        id
                        name
                        products {
                            id
                            name
                            description
                            salePrice
                            imageBase64
                        }
                    }
                }
            }
        }
    }
`;

// Query para obtener documentos disponibles
export const GET_DOCUMENTS = gql`
    query GetDocuments($branchId: ID!) {
        documentsByBranch(branchId: $branchId) {
            id
            code
            description
            isActive
        }
    }
`;

// Query para obtener series de un documento
export const GET_SERIALS_BY_DOCUMENT = gql`
    query GetSerialsByDocument($documentId: ID!) {
        serialsByDocument(documentId: $documentId) {
            id
            serial
            isActive
        }
    }
`;

// Query para obtener documentos con sus series incluidas
export const GET_DOCUMENTS_WITH_SERIALS = gql`
    query GetDocumentsWithSerials($branchId: ID!) {
        documentsByBranch(branchId: $branchId) {
            id
            code
            description
            isActive
            serials {
                id
                serial
                isActive
            }
        }
    }
`;

// Query para obtener cajas registradoras de la sucursal
export const GET_CASH_REGISTERS = gql`
    query GetCashRegisters($branchId: ID!) {
        cashRegistersByBranch(branchId: $branchId) {
            id
            name
            cashType
            currentBalance
            isActive
            status
            currentOpening {
                id
                openingAmount
                notes
                openedAt
                user {
                    id
                    fullName
                }
            }
        }
    }
`;

// Campos de detalle de operación para Orden (incluye product anidado: stock, subcategoría)
const OPERATION_DETAIL_FIELDS = `
    id
    quantity
    unitMeasure
    unitValue
    unitPrice
    total
    notes
    productId
    productCode
    productName
    productDescription
    productType
    isCanceled
    isPrepared
    isPrinted
    printedAt
    promoInfo
    product {
        id
        code
        name
        productType
        salePrice
        subcategoryId
        currentStock
        stockMin
        managesStock
        unitMeasure
    }
    comboComponents {
        id
        productId
        productName
        quantity
    }
`;

// Query para obtener la operación activa de una mesa
export const GET_OPERATION_BY_TABLE = gql`
    query GetOperationByTable($tableId: ID!, $branchId: ID!) {
        operationByTable(tableId: $tableId, branchId: $branchId) {
            id
            order
            status
            total
            subtotal
            igvAmount
            igvPercentage
            operationType
            operationDate
            notes
            user {
                id
                firstName
                lastName
                fullName
                dni
            }
            details {
                ${OPERATION_DETAIL_FIELDS}
            }
        }
    }
`;

// Query para obtener una operación por su ID
export const GET_OPERATION_BY_ID = gql`
    query GetOperationById($operationId: ID!) {
        operationById(pk: $operationId) {
            id
            order
            status
            operationType
            operationDate
            subtotal
            igvAmount
            igvPercentage
            total
            notes
            tableId
            table {
                id
                name
            }
            userId
            user {
                id
                firstName
                lastName
                fullName
                dni
            }
            personId
            branchId
            details {
                ${OPERATION_DETAIL_FIELDS}
                issuedItems {
                    id
                    quantity
                    issuedDocument {
                        id
                        billingStatus
                    }
                }
            }
        }
    }
`;

// Operación por ID para caja: mismos datos que GET_OPERATION_BY_ID, query más liviana en details
export const GET_OPERATION_BY_ID_FOR_CASH = gql`
    query GetOperationByIdForCash($operationId: ID!) {
        operationById(pk: $operationId) {
            id
            order
            status
            operationType
            operationDate
            subtotal
            igvAmount
            igvPercentage
            total
            notes
            tableId
            table {
                id
                name
            }
            userId
            user {
                id
                firstName
                lastName
                fullName
                dni
            }
            personId
            branchId
            reservationDepositAmount
            reservationDepositPending
            reservationDepositApplied
            reservationDepositGuestName
            details {
                id
                quantity
                unitMeasure
                unitValue
                unitPrice
                total
                notes
                productId
                productCode
                productName
                productDescription
                productType
                isCanceled
                isPrepared
                isPrinted
                printedAt
                promoInfo
                comboComponents {
                    id
                    productId
                    productName
                    quantity
                }
                issuedItems {
                    id
                    quantity
                    issuedDocument {
                        id
                        billingStatus
                    }
                }
            }
        }
    }
`;

// Query para obtener pisos de la sucursal
export const GET_FLOORS_BY_BRANCH = gql`
    query GetFloorsByBranch($branchId: ID!) {
        floorsByBranch(branchId: $branchId) {
            id
            name
            capacity
            order
            isActive
        }
    }
`;

// Query para obtener mesas de un piso específico
export const GET_TABLES_FOR_RESERVATION = gql`
    query GetTablesForReservation($branchId: ID!) {
        tablesByBranch(branchId: $branchId) {
            id
            name
            capacity
            status
            isActive
            floor {
                id
                name
            }
        }
    }
`;

export const GET_CONFIRMED_RESERVATIONS = gql`
    query GetConfirmedReservations($branchId: ID!) {
        tableReservationsByBranch(branchId: $branchId, status: "CONFIRMED") {
            id
            tableId
            tableName
            table {
                id
                status
                floor {
                    id
                    name
                }
            }
            guestName
            guestPhone
            scheduledAt
            guestCount
            notes
            depositAmount
            depositPayment {
                id
                paymentMethod
            }
        }
    }
`;

export const GET_RESERVATION_HISTORY = gql`
    query GetReservationHistory(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $status: String
        $search: String
        $page: Int
        $pageSize: Int
    ) {
        reservationHistory(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            status: $status
            search: $search
            page: $page
            pageSize: $pageSize
        ) {
            totalCount
            summary {
                total
                confirmed
                unclosed
                seated
                cancelled
                noShow
                depositReceived
                depositApplied
                depositRefunded
                depositRetained
                depositHeld
            }
            items {
                id
                status
                scheduledAt
                tableName
                floorName
                guestName
                guestPhone
                guestCount
                notes
                createdAt
                createdByName
                closedAt
                closedByName
                closeReason
                orderNumber
                documents
                depositStatus
                depositMethod
                depositAmount
                depositApplied
                depositRefunded
            }
        }
    }
`;

export const GET_TABLES_BY_FLOOR = gql`
    query GetTablesByFloor($floorId: ID!) {
        tablesByFloor(floorId: $floorId) {
            id
            name
            shape
            positionX
            positionY
            capacity
            isActive
            status
            currentOperationId
            currentOperation {
                id
                operationDate
                notes
            }
            occupiedById
            userName
            sessionLockedById
            sessionLockExpiresAt
            sessionLockedByName
            activeReservation {
                id
                guestName
                guestPhone
                scheduledAt
                guestCount
                notes
                depositAmount
                depositPayment {
                    id
                    paymentMethod
                }
            }
        }
    }
`;

// Query para obtener categorías de la sucursal.
// includeInactive=false (por defecto): solo activas y subcategorías activas (venta).
// includeInactive=true: todas (configuración / gestión).
export const GET_CATEGORIES_BY_BRANCH = gql`
    query GetCategoriesByBranch(
        $branchId: ID!
        $includeInactive: Boolean = false
    ) {
        categoriesByBranch(
            branchId: $branchId
            includeInactive: $includeInactive
        ) {
            id
            name
            description
            icon
            color
            order
            isActive
            alias
            showInMenu
            subcategories {
                id
                name
                description
                icon
                color
                order
                isActive
            }
        }
    }
`;

export const SEARCH_CATEGORIES = gql`
    query SearchCategories(
        $branchId: ID!
        $search: String!
        $limit: Int
        $includeInactive: Boolean
    ) {
        searchCategories(
            branchId: $branchId
            search: $search
            limit: $limit
            includeInactive: $includeInactive
        ) {
            id
            name
            description
            icon
            color
            order
            isActive
            alias
            showInMenu
        }
    }
`;

export const SEARCH_SUBCATEGORIES = gql`
    query SearchSubcategories(
        $branchId: ID!
        $search: String!
        $categoryId: ID
        $limit: Int
        $includeInactive: Boolean
    ) {
        searchSubcategories(
            branchId: $branchId
            search: $search
            categoryId: $categoryId
            limit: $limit
            includeInactive: $includeInactive
        ) {
            id
            name
            description
            icon
            color
            order
            isActive
            category {
                id
                name
            }
        }
    }
`;

/** Solo categorías (sin subcategorías anidadas): menos peso al abrir mesa / pedido. */
export const GET_CATEGORIES_BY_BRANCH_LIGHT = gql`
    query GetCategoriesByBranchLight($branchId: ID!) {
        categoriesByBranch(branchId: $branchId) {
            id
            name
            description
            icon
            color
            order
            isActive
            alias
            showInMenu
        }
    }
`;

// Query para obtener subcategorías por categoría
export const GET_SUBCATEGORIES_BY_CATEGORY = gql`
    query GetSubcategoriesByCategory($categoryId: ID!) {
        subcategoriesByCategory(categoryId: $categoryId) {
            id
            name
            description
            icon
            color
            order
            isActive
            category {
                id
                name
            }
        }
    }
`;

// Query para obtener productos por categoría
export const GET_PRODUCTS_BY_CATEGORY = gql`
    query GetProductsByCategory($categoryId: ID!) {
        productsByCategory(categoryId: $categoryId) {
            id
            code
            name
            description
            salePrice
            image
            preparationTime
            productType
            isActive
            currentStock
            stockMin
            managesStock
            subcategoryId
            subcategory {
                id
                name
                category {
                    id
                    name
                }
            }
        }
    }
`;

// Query para obtener productos por subcategoría
export const GET_PRODUCTS_BY_SUBCATEGORY = gql`
    query GetProductsBySubcategory($subcategoryId: ID!) {
        productsBySubcategory(subcategoryId: $subcategoryId) {
            id
            code
            name
            description
            productType
            salePrice
            purchasePrice
            unitMeasure
            preparationTime
            currentStock
            stockMin
            stockMax
            managesStock
            managesStockLocked
            isActive
            subcategoryId
            subcategory {
                id
                name
                category {
                    id
                    name
                }
            }
        }
    }
`;

// Query para obtener todos los productos de la sucursal
export const GET_PRODUCTS_BY_BRANCH = gql`
    query GetProductsByBranch($branchId: ID!) {
        productsByBranch(branchId: $branchId) {
            id
            code
            name
            description
            salePrice
            image
            preparationTime
            productType
            isActive
            subcategoryId
            subcategory {
                id
                name
                category {
                    id
                    name
                }
            }
            purchasePrice
            unitMeasure
            currentStock
            stockMin
            stockMax
            managesStock
            asPromotion {
                id
                name
                promotionType
            }
        }
    }
`;

// Query unificada: filtros opcionales; sin imagen (listados / inventario categoría).
export const GET_PRODUCTS = gql`
    query GetProducts(
        $branchId: ID!
        $productType: String
        $categoryId: ID
        $subcategoryId: ID
    ) {
        products(
            branchId: $branchId
            productType: $productType
            categoryId: $categoryId
            subcategoryId: $subcategoryId
        ) {
            id
            code
            name
            description
            salePrice
            preparationTime
            productType
            isActive
            subcategoryId
            subcategory {
                id
                name
                category {
                    id
                    name
                }
            }
            purchasePrice
            unitMeasure
            currentStock
            stockMin
            stockMax
            managesStock
            managesStockLocked
            image
            asPromotion {
                id
                name
                promotionType
            }
        }
    }
`;

// Query para obtener productos con información de inventario
export const GET_PRODUCTS_WITH_STOCK = gql`
    query GetProductsWithStock($branchId: ID!) {
        productsByBranch(branchId: $branchId) {
            id
            code
            name
            description
            salePrice
            purchasePrice
            unitMeasure
            currentStock
            stockMin
            stockMax
            image
            isActive
            productType
            subcategoryId
            managesStock
        }
    }
`;

// Query para obtener producto por código (productByCode en schema camelCase)
// Búsqueda exacta, insensible a mayúsculas/minúsculas
export const GET_PRODUCT_BY_CODE = gql`
    query GetProductByCode($branchId: ID!, $code: String!) {
        productByCode(branchId: $branchId, code: $code) {
            id
            code
            name
            description
            salePrice
            image
            preparationTime
            isActive
            subcategoryId
            productType
            purchasePrice
            unitMeasure
            currentStock
            stockMin
            stockMax
            managesStock
        }
    }
`;

// Query para buscar productos
export const SEARCH_PRODUCTS = gql`
    query SearchProducts($search: String!, $branchId: ID!, $limit: Int) {
        searchProducts(search: $search, branchId: $branchId, limit: $limit) {
            id
            code
            name
            description
            salePrice
            image
            preparationTime
            isActive
            subcategoryId
            productType
            purchasePrice
            unitMeasure
            currentStock
            stockMin
            stockMax
            managesStock
        }
    }
`;

// Query para obtener mensajes broadcast no leídos del usuario actual
export const GET_MY_UNREAD_MESSAGES = gql`
    query GetMyUnreadMessages {
        myUnreadMessages {
            id
            message
            recipients
            createdAt
            sender {
                id
                fullName
                role
            }
        }
    }
`;

// Query para obtener sucursales
export const GET_BRANCHES = gql`
    query GetBranches {
        branches {
            id
            name
            isActive
        }
    }
`;

// Query para obtener datos completos de una sucursal (multisucursal).
// El esquema expone branchById, no branch.
export const GET_BRANCH_FULL = gql`
    query GetBranchFull($branchId: ID!) {
        branchById(id: $branchId) {
            id
            serial
            name
            address
            phone
            logo
            latitude
            longitude
            igvPercentage
            taxAffectationType
            pdfSize
            pdfColor
            isActive
            isPayment
            isBilling
            isDelivery
            isMultiWaiterEnabled
            isCommandItemMode
            separateRepeatedItems
            allowCloseWithOccupiedTables
            allowCashOpenings
            allowCashClosureSheet
            tipsEnabled
            suggestedTipPercent
            tipAllowSplit
            tipDefaultRecipientMode
            isKitchenPrint
            isKitchenDisplay
            requireWaiterPassword
            printCancellations
            users {
                id
                firstName
                lastName
                dni
                role
            }
            floors {
                id
                name
                capacity
                floorImage
                isActive
                order
                tables {
                    id
                    name
                    shape
                    positionX
                    positionY
                    capacity
                    status
                    isActive
                    currentOperationId
                    occupiedById
                    userName
                    sessionLockedById
                    sessionLockedByName
                    sessionLockExpiresAt
                }
            }
            categories {
                id
                name
                description
                order
                isActive
                subcategories {
                    id
                    name
                    description
                    order
                    isActive
                    notes {
                        id
                        note
                        isActive
                    }
                }
            }
        }
    }
`;

export const GET_BRANCH_BY_ID = gql`
    query GetBranchById($id: ID!) {
        branchById(id: $id) {
            id
            serial
            name
            address
            phone
            logo
            latitude
            longitude
            igvPercentage
            taxAffectationType
            pdfSize
            pdfColor
            isActive
            isPayment
            isBilling
            isDelivery
            isMultiWaiterEnabled
            isCommandItemMode
            separateRepeatedItems
            allowCloseWithOccupiedTables
            allowCashOpenings
            allowCashClosureSheet
            tipsEnabled
            suggestedTipPercent
            tipAllowSplit
            tipDefaultRecipientMode
            isKitchenPrint
            isKitchenDisplay
            requireWaiterPassword
            printCancellations
        }
    }
`;

// Asistente IA: configuración de la empresa en contexto (sin claves).
export const GET_ASSISTANT_STATUS = gql`
    query GetAssistantStatus {
        assistantStatus {
            provider
            model
            isEnabled
            hasApiKey
            monthlyBudgetUsd
            monthlyTokenLimit
            tokensUsedMonth
            tokensRemaining
            tokensRemainingPercent
        }
    }
`;

// Soporte: permisos efectivos y elevación vigente de la cuenta actual.
export const GET_SUPPORT_PERMISSIONS = gql`
    query GetSupportPermissions {
        currentUser {
            id
            role
            effectivePermissions
            supportElevationExpiresAt
            supportElevationTicket
            supportTotpEnabled
        }
    }
`;

// Soporte: todas las sucursales activas (con su empresa) para el selector de contexto.
export const SUPPORT_BRANCHES = gql`
    query SupportBranches($search: String, $companyId: ID) {
        supportBranches(search: $search, companyId: $companyId) {
            id
            serial
            name
            address
            phone
            logo
            latitude
            longitude
            igvPercentage
            taxAffectationType
            pdfSize
            pdfColor
            isActive
            isPayment
            isBilling
            isDelivery
            isMultiWaiterEnabled
            isCommandItemMode
            separateRepeatedItems
            allowCloseWithOccupiedTables
            allowCashOpenings
            allowCashClosureSheet
            tipsEnabled
            suggestedTipPercent
            tipAllowSplit
            tipDefaultRecipientMode
            isKitchenPrint
            isKitchenDisplay
            requireWaiterPassword
            printCancellations
            company {
                id
                ruc
                denomination
                commercialName
                address
                phone
                email
                logo
                isActive
                usesWarehouses
                usesMasterIngredients
                usesConglomerateTransfers
            }
        }
    }
`;

export const GET_WAITER_TIPS_SUMMARY = gql`
    query GetWaiterTipsSummary(
        $branchId: ID!
        $startDate: DateTime
        $endDate: DateTime
        $waiterId: ID
    ) {
        waiterTipsSummary(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            waiterId: $waiterId
        ) {
            waiterId
            waiterName
            totalAmount
            tipCount
            methods {
                methodCode
                methodName
                totalAmount
                count
            }
        }
    }
`;

// Query para obtener usuarios/empleados por sucursal
// includeInactive: solo aplica con rol ADMIN en backend; si no, se devuelven solo activos
export const GET_USERS_BY_BRANCH = gql`
    query GetUsersByBranch($branchId: ID!, $includeInactive: Boolean) {
        usersByBranch(branchId: $branchId, includeInactive: $includeInactive) {
            id
            dni
            email
            firstName
            lastName
            fullName
            role
            phone
            isActive
            photoBase64
            customPermissions
        }
    }
`;

/** Mismos campos que GET_USERS_BY_BRANCH salvo foto — menos peso en red (permisos, caja, listas). Usar GET_USERS_BY_BRANCH donde se muestre la foto (login). */
export const GET_USERS_BY_BRANCH_LIGHT = gql`
    query GetUsersByBranchLight($branchId: ID!, $includeInactive: Boolean) {
        usersByBranch(branchId: $branchId, includeInactive: $includeInactive) {
            id
            dni
            email
            firstName
            lastName
            fullName
            role
            phone
            isActive
            customPermissions
        }
    }
`;

/** Usuarios de una sede filtrados por rol (ej. MOTORIZADO, para el selector de delivery). */
export const GET_USERS_BY_BRANCH_ROLE = gql`
    query GetUsersByBranchRole($branchId: ID!, $role: String) {
        usersByBranch(branchId: $branchId, role: $role) {
            id
            firstName
            lastName
            fullName
            role
            isActive
        }
    }
`;

// Solo ADMIN: lista de permisos disponibles (códigos del sistema)
// Backend Graphene suele exponer el campo como available_permissions (snake_case)
export const GET_AVAILABLE_PERMISSIONS = gql`
    query GetAvailablePermissions {
        available_permissions {
            id
            code
            name
            description
        }
    }
`;

// Query para buscar empleados (nombre, apellido, DNI) - para reporte de empleados
export const SEARCH_USERS = gql`
    query SearchUsers($branchId: ID!, $query: String!) {
        searchUsers(branchId: $branchId, query: $query) {
            id
            dni
            firstName
            lastName
            fullName
            role
        }
    }
`;

// Query para obtener resumen de pagos
export const GET_PAYMENT_SUMMARY = gql`
    query GetPaymentSummary($branchId: ID!) {
        paymentSummary(branchId: $branchId) {
            totalPayments
            totalIncome
            totalExpenses
            pendingPayments
            paidPayments
            cashBalance
            digitalBalance
            bankBalance
        }
    }
`;

// Query para obtener resumen de métodos de pago
export const GET_PAYMENT_METHODS_SUMMARY = gql`
    query GetPaymentMethodsSummary($branchId: ID!) {
        paymentMethodsSummary(branchId: $branchId) {
            method
            totalAmount
            count
            percentage
        }
    }
`;

// Query para obtener preview de cierre de caja
export const GET_CASH_CLOSURE_PREVIEW = gql`
    query GetCashClosurePreview(
        $branchId: ID!
        $cashRegisterId: ID!
        $userId: ID
    ) {
        cashClosurePreview(
            branchId: $branchId
            cashRegisterId: $cashRegisterId
            userId: $userId
        ) {
            branchId
            branchName
            cashRegisterId
            cashRegisterName
            nextClosureNumber
            totalPaymentsPending
            totalIncome
            totalExpense
            netTotal
            canClose
            previewDate
            usersSummary {
                userId
                userName
                userRole
                totalIncome
                totalExpense
                netTotal
                paymentsCount
                operationsCount
                dishesCount
                hasOccupiedTables
                occupiedTablesCount
                occupiedTablesNames
                canClose
                paymentMethods {
                    methodCode
                    methodName
                    income
                    expense
                    net
                }
            }
            generalPaymentMethods {
                methodCode
                methodName
                income
                expense
                net
            }
            warnings {
                type
                message
            }
        }
    }
`;

// Query para obtener cierres de caja
export const GET_CASH_CLOSURES = gql`
    query GetCashClosures(
        $branchId: ID!
        $userId: ID
        $startDate: Date
        $endDate: Date
        $cashRegisterId: ID
        $byCashOpening: Boolean
    ) {
        cashClosures(
            branchId: $branchId
            userId: $userId
            startDate: $startDate
            endDate: $endDate
            cashRegisterId: $cashRegisterId
            byCashOpening: $byCashOpening
        ) {
            id
            closureNumber
            closedAt
            openedAt
            totalIncome
            totalExpense
            netTotal
            user {
                id
                fullName
                role
            }
            cashRegister {
                id
                name
                cashType
            }
            branch {
                id
                name
            }
        }
    }
`;

// Cargos operativos para la hoja de cierre de caja (por sucursal)
export const GET_CLOSURE_STAFF_POSITIONS_BY_BRANCH = gql`
    query GetClosureStaffPositionsByBranch(
        $branchId: ID!
        $includeInactive: Boolean
    ) {
        closureStaffPositionsByBranch(
            branchId: $branchId
            includeInactive: $includeInactive
        ) {
            id
            name
            sortOrder
            isActive
        }
    }
`;

// Hoja de liquidación manual de un cierre
export const GET_CASH_CLOSURE_SHEET = gql`
    query GetCashClosureSheet($closureId: ID!) {
        cashClosureSheet(closureId: $closureId) {
            id
            sheetDate
            cashierName
            cardSales
            cashSales
            yapeSales
            totalSales
            totalExpenses
            netSales
            paymentsTotal
            purchaseExpensesTotal
            observations
            staffRows {
                id
                rowNumber
                position
                staffName
                shiftTime
                payments
                purchaseExpense
                total
                user {
                    id
                    fullName
                }
            }
        }
    }
`;

// Reporte detallado de un cierre ya realizado (para exportar/imprimir el PDF completo)
export const GET_CASH_CLOSURE_DETAIL = gql`
    query GetCashClosureDetail($closureId: ID!) {
        cashClosureDetail(closureId: $closureId) {
            closureId
            closureNumber
            companyName
            companyRuc
            branchName
            branchAddress
            status
            openedAt
            closedAt
            reportDate
            employeeName
            cashRegisterName
            openingAmount
            totalIncome
            totalExpense
            netTotal
            realCash
            openings {
                description
                amount
            }
            expenses {
                motive
                amount
            }
            documentsByType {
                documentName
                count
                total
            }
            documentsRange {
                documentName
                first
                last
            }
            salesByMethod {
                methodCode
                methodName
                count
                total
            }
            products {
                productName
                quantity
                discount
                total
            }
            totals {
                productsCount
                productsValue
                individualDiscountsValue
                globalDiscountsValue
            }
        }
    }
`;

// Query para obtener pagos pendientes de cierre (movimientos de caja sin cerrar)
export const GET_PAYMENTS_PENDING_CLOSURE = gql`
    query GetPaymentsPendingClosure(
        $cashRegisterId: ID!
        $transactionType: String
        $paymentMethod: String
    ) {
        paymentsPendingClosure(
            cashRegisterId: $cashRegisterId
            transactionType: $transactionType
            paymentMethod: $paymentMethod
        ) {
            id
            paymentDate
            paidAmount
            totalAmount
            transactionType
            paymentMethod
            paymentPurpose
            status
            user {
                id
                fullName
            }
            operation {
                id
                order
            }
            issuedDocument {
                id
                serial
                number
            }
            notes
        }
    }
`;

// Query para obtener pagos de un cierre de caja (detalle)
export const GET_PAYMENTS_BY_CLOSURE = gql`
    query GetPaymentsByClosure($cashClosureId: ID!) {
        paymentsByClosure(cashClosureId: $cashClosureId) {
            id
            paymentDate
            paidAmount
            totalAmount
            transactionType
            paymentMethod
            status
            user {
                id
                fullName
            }
            operation {
                id
                order
            }
            issuedDocument {
                id
                serial
                number
            }
            notes
        }
    }
`;

// Query para obtener pagos por rango de fechas (ingresos y egresos)
export const GET_PAYMENTS_BY_DATE_RANGE = gql`
    query GetPaymentsByDateRange(
        $branchId: ID!
        $startDate: DateTime!
        $endDate: DateTime!
    ) {
        paymentsByDateRange(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
        ) {
            id
            paymentDate
            paidAmount
            totalAmount
            transactionType
            paymentMethod
            paymentPurpose
            status
            isActive
            notes
            referenceNumber
            user {
                id
                fullName
            }
            tipWaiter {
                id
                fullName
            }
            operation {
                id
                order
                operationType
            }
            issuedDocument {
                id
                serial
                number
            }
            cashRegister {
                id
                name
            }
            cashClosure {
                id
                closureNumber
            }
        }
    }
`;

// Query para obtener recetas de un producto
export const GET_RECIPES_BY_PRODUCT = gql`
    query GetRecipesByProduct($productId: ID!) {
        recipesByProduct(productId: $productId) {
            id
            quantity
            unitMeasure
            notes
            product {
                id
                name
                code
            }
            ingredient {
                id
                name
                code
                unitMeasure
            }
        }
    }
`;

// Query para obtener stocks por sucursal (Stock actual desde el servidor)
export const GET_STOCKS_BY_BRANCH = gql`
    query GetStocksByBranch($branchId: ID!) {
        stocksByBranch(branchId: $branchId) {
            id
            currentQuantity
            averageCost
            product {
                id
                code
                name
                productType
                unitMeasure
                isActive
            }
        }
    }
`;

// Query para obtener reporte de movimientos de stock (Kardex)
// StockMovementsReportResultType tiene: movements (lista) y openingBalances (lista)
export const GET_STOCK_MOVEMENTS_REPORT = gql`
    query GetStockMovementsReport(
        $branchId: ID!
        $productId: ID
        $warehouseId: ID
        $startDate: DateTime!
        $endDate: DateTime!
    ) {
        stockMovementsReport(
            branchId: $branchId
            productId: $productId
            warehouseId: $warehouseId
            startDate: $startDate
            endDate: $endDate
        ) {
            movements {
                id
                movementType
                movementTypeDisplay
                quantity
                unitCost
                totalCost
                reason
                createdAt
                productId
                productCode
                productName
                productType
                productTypeDisplay
                stockId
                currentQuantity
                averageCost
                operationId
                operationOrder
                operationType
                operationDate
                userId
                userName
                branchId
                branchName
            }
            openingBalances {
                stockId
                productId
                openingQuantity
            }
        }
    }
`;

// Query para obtener todas las personas de la sucursal (se filtra por isSupplier en el frontend)
export const GET_PERSONS_BY_BRANCH = gql`
    query GetPersonsByBranch($branchId: ID!) {
        personsByBranch(branchId: $branchId) {
            id
            name
            documentType
            documentNumber
            email
            phone
            address
            isSupplier
            isActive
        }
    }
`;

// Query para obtener proveedores (personas con is_supplier=true)
// Usa GET_PERSONS_BY_BRANCH y filtra en el frontend
export const GET_SUPPLIERS_BY_BRANCH = GET_PERSONS_BY_BRANCH;

const PURCHASE_OPERATION_FIELDS = `
    id
    order
    operationDate
    operationType
    status
    subtotal
    igvAmount
    igvPercentage
    total
    notes
    cancelledAt
    person {
        id
        name
        documentNumber
        email
        phone
    }
    user {
        id
        fullName
    }
    details {
        id
        quantity
        unitMeasure
        unitValue
        unitPrice
        notes
        isCanceled
        product {
            id
            code
            name
            productType
            unitMeasure
            purchasePrice
            currentStock
            managesStock
        }
    }
`;

// Query para obtener operaciones de compra (purchases_by_branch)
export const GET_PURCHASE_OPERATIONS = gql`
    query GetPurchaseOperations($branchId: ID!) {
        purchasesByBranch(branchId: $branchId) {
            ${PURCHASE_OPERATION_FIELDS}
        }
    }
`;

// Query para compras filtradas por fechas y tipo de producto
export const GET_PURCHASES_FILTERED = gql`
    query GetPurchasesFiltered(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $productTypes: [String]
    ) {
        purchasesFiltered(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            productTypes: $productTypes
        ) {
            ${PURCHASE_OPERATION_FIELDS}
        }
    }
`;

// Query para obtener una operación de compra por ID (operation_by_id)
export const GET_PURCHASE_OPERATION = gql`
    query GetPurchaseOperation($operationId: ID!) {
        operationById(pk: $operationId) {
            ${PURCHASE_OPERATION_FIELDS}
        }
    }
`;

// Query para obtener reporte de ventas (documentos emitidos)
export const GET_SALES_REPORT = gql`
    query GetSalesReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $documentId: ID
        $byCashOpening: Boolean
        $page: Int
        $pageSize: Int
        $exportAll: Boolean
    ) {
        salesReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            documentId: $documentId
            byCashOpening: $byCashOpening
            page: $page
            pageSize: $pageSize
            exportAll: $exportAll
        ) {
            listTotalCount
            page
            pageSize
            chartDailySales {
                date
                amount
                documentCount
            }
            chartByDocumentType {
                documentCode
                documentDescription
                amount
                documentCount
            }
            chartByBillingStatus {
                billingStatus
                documentCount
            }
            documents {
                id
                serial
                number
                cdrPath
                signedXmlPath
                xmlPath
                sunatOperationId
                emissionDate
                emissionTime
                totalAmount
                totalDiscount
                globalDiscount
                globalDiscountPercent
                billingStatus
                igvAmount
                hashCode
                notes
                document {
                    id
                    code
                    description
                }
                person {
                    id
                    name
                    documentNumber
                    documentType
                }
                operation {
                    id
                    order
                    status
                    operationType
                    serviceType
                    total
                    isFullyPaid
                    user {
                        id
                        fullName
                    }
                    table {
                        id
                        name
                        floor {
                            id
                            name
                        }
                    }
                }
                items {
                    id
                    quantity
                    unitValue
                    unitPrice
                    discount
                    subtotal
                    total
                    operationDetail {
                        id
                        notes
                        product {
                            id
                            code
                            name
                        }
                    }
                }
                reservationDepositMethod
                reservationDepositAmount
                payments {
                    id
                    paymentMethod
                    transactionType
                    paymentPurpose
                    paidAmount
                    paymentDate
                    status
                    isActive
                    cashClosure {
                        id
                    }
                    user {
                        id
                        fullName
                    }
                }
                user {
                    id
                    fullName
                }
                branch {
                    id
                    name
                    igvPercentage
                    company {
                        ruc
                    }
                }
            }
            summary {
                totalDocuments
                totalAmount
                totalCash
                totalYape
                totalPlin
                totalCard
                totalTransfer
                totalRappi
                totalPedidoYa
                totalLlamaFood
                totalCredito
                totalOthers
            }
        }
    }
`;

// Query para obtener reporte de productos vendidos
export const GET_SOLD_PRODUCTS_REPORT = gql`
    query GetSoldProductsReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $productId: ID
        $byCashOpening: Boolean
    ) {
        soldProductsReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            productId: $productId
            byCashOpening: $byCashOpening
        ) {
            products {
                code
                name
                totalQuantity
                avgUnitPrice
                totalAmount
            }
            summary {
                totalItemsSold
                grandTotal
            }
        }
    }
`;

// Platos y bebidas con control de stock agotados o por agotarse
export const GET_MENU_STOCK_ALERTS = gql`
    query GetMenuStockAlerts($branchId: ID!) {
        menuStockAlerts(branchId: $branchId) {
            id
            code
            name
            currentStock
        }
    }
`;

// Historial de cambios en el stock de un plato
export const GET_DISH_STOCK_HISTORY = gql`
    query GetDishStockHistory($productId: ID!, $limit: Int, $offset: Int) {
        dishStockHistory(productId: $productId, limit: $limit, offset: $offset) {
            totalCount
            items {
                id
                date
                changeType
                description
                previousStock
                newStock
                order
                userName
            }
        }
    }
`;

// Detalle de misceláneos (ventas fuera de carta)
export const GET_MISC_SALES = gql`
    query GetMiscSales($branchId: ID!, $startDate: Date!, $endDate: Date!) {
        miscSales(branchId: $branchId, startDate: $startDate, endDate: $endDate) {
            id
            date
            order
            name
            quantity
            unitPrice
            total
            createdByName
            kitchenCategoryName
        }
    }
`;

// Reporte de compras (operaciones + productos agregados)
export const GET_PURCHASES_REPORT = gql`
    query GetPurchasesReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $productTypes: [String]
        $personId: ID
        $includeCancelled: Boolean
    ) {
        purchasesReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            productTypes: $productTypes
            personId: $personId
            includeCancelled: $includeCancelled
        ) {
            operations {
                ${PURCHASE_OPERATION_FIELDS}
            }
            products {
                id
                code
                name
                productType
                totalQuantity
                avgUnitPrice
                totalAmount
            }
            summary {
                totalOperations
                totalAmount
                totalSubtotal
                totalIgv
                totalItemsQuantity
                cancelledOperations
            }
        }
    }
`;

// Consolidado de platos y bebidas facturados agrupados por categoría (documentos emitidos válidos)
export const GET_CATEGORY_SALES_REPORT = gql`
    query GetCategorySalesReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $categoryId: ID
    ) {
        categorySalesReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            categoryId: $categoryId
        ) {
            categories {
                categoryId
                categoryName
                categoryOrder
                totalQuantity
                totalAmount
                products {
                    productId
                    code
                    name
                    totalQuantity
                    totalAmount
                }
            }
            summary {
                grandTotalQuantity
                grandTotalAmount
            }
        }
    }
`;

// Resumen de ventas por empleado (sin detalle de operaciones) — para ranking
export const GET_USER_SALES_SUMMARY = gql`
    query GetUserSalesSummary(
        $branchId: ID!
        $userId: ID!
        $startDate: Date!
        $endDate: Date!
    ) {
        userSalesReport(
            branchId: $branchId
            userId: $userId
            startDate: $startDate
            endDate: $endDate
        ) {
            summary {
                totalOperations
                grandTotal
            }
        }
    }
`;

// Query para obtener reporte de ventas por empleado
export const GET_USER_SALES_REPORT = gql`
    query GetUserSalesReport(
        $branchId: ID!
        $userId: ID!
        $startDate: Date!
        $endDate: Date!
    ) {
        userSalesReport(
            branchId: $branchId
            userId: $userId
            startDate: $startDate
            endDate: $endDate
        ) {
            operations {
                id
                order
                operationDate
                total
                status
                user {
                    id
                    fullName
                }
                details {
                    id
                    productId
                    quantity
                    unitPrice
                    total
                    notes
                    productName
                    productCode
                    productType
                    comboComponents {
                        id
                        productId
                        productName
                        quantity
                    }
                }
            }
            summary {
                totalOperations
                grandTotal
            }
        }
    }
`;

// Reporte de motorizados: documentos emitidos de ventas delivery, filtrable por motorizado y rango de fechas
export const GET_DRIVER_DELIVERY_REPORT = gql`
    query GetDriverDeliveryReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $driverId: ID
    ) {
        driverDeliveryReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            driverId: $driverId
        ) {
            documents {
                id
                serial
                number
                emissionDate
                emissionTime
                clientName
                clientDocumentNumber
                deliveryPrice
                totalAmount
                billingStatus
                driverId
                driverName
            }
            summary {
                totalDocuments
                totalDeliveryPrice
                totalSaleAmount
            }
        }
    }
`;

// Reporte de clientes: documentos emitidos con cliente identificado, con resumen por método de pago
export const GET_CLIENT_SALES_REPORT = gql`
    query GetClientSalesReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
    ) {
        clientSalesReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
        ) {
            documents {
                id
                serial
                number
                emissionDate
                emissionTime
                clientName
                clientDocumentNumber
                clientDocumentType
                documentCode
                documentDescription
                paymentMethods
                totalAmount
                billingStatus
                isCreditSale
                isOutsideSelectedPeriod
                creditPaymentId
                editablePaymentMethod
                canEditPaymentMethod
            }
            summary {
                totalDocuments
                totalClients
                totalAmount
                totalCash
                totalYape
                totalPlin
                totalCard
                totalTransfer
                totalRappi
                totalPedidoYa
                totalLlamaFood
                totalCredito
                totalOthers
            }
        }
    }
`;

// Query para obtener reporte de anulaciones
export const GET_CANCELLATION_REPORT = gql`
    query GetCancellationReport(
        $branchId: ID!
        $startDate: Date!
        $endDate: Date!
        $filterType: CancellationReportFilterEnum
    ) {
        cancellationReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            filterType: $filterType
        ) {
            operations {
                operationId
                order
                status
                tableName
                waiterName
                cancelledByName
                operationDate
                cancelledAt
                cancellationReason
                cancelledItems {
                    detailId
                    productName
                    quantity
                    unitPrice
                    total
                    notes
                    cancellationReason
                    createdAt
                    createdByName
                    cancelledAt
                    cancelledByName
                }
                cancelledTotal
            }
            summary {
                totalOperations
                totalCancelledItems
                totalCancelledAmount
            }
        }
    }
`;

// Query para obtener subcategorías con sus modificadores
export const GET_SUBCATEGORIES_WITH_MODIFIERS = gql`
    query GetSubcategoriesWithModifiers($branchId: ID!) {
        categoriesByBranch(branchId: $branchId) {
            id
            name
            icon
            color
            subcategories {
                id
                name
                description
                icon
                color
                order
                isActive
                notes {
                    id
                    note
                    isActive
                }
            }
        }
    }
`;

// Query para obtener modificadores de una subcategorías
export const GET_MODIFIERS_BY_SUBCATEGORY = gql`
    query GetModifiersBySubcategory($subcategoryId: ID!) {
        notesBySubcategory(subcategoryId: $subcategoryId) {
            id
            note
            isActive
            createdAt
            updatedAt
            subcategory {
                id
                name
                category {
                    id
                    name
                }
            }
        }
    }
`;

// Query para buscar persona por documento (DNI/RUC) en local o SUNAT
export const SEARCH_PERSON_BY_DOCUMENT = gql`
    query SearchPersonByDocument(
        $documentType: String!
        $documentNumber: String!
        $branchId: ID!
    ) {
        searchPersonByDocument(
            documentType: $documentType
            documentNumber: $documentNumber
            branchId: $branchId
        ) {
            foundLocally
            foundInSunat
            person {
                id
                name
                documentType
                documentNumber
                email
                phone
                address
                isSupplier
                isActive
                isCustomer
            }
        }
    }
`;

// Query para obtener items disponibles para re-emitir desde documento anulado
export const GET_REISSUEABLE_ITEMS = gql`
    query GetReissueableItems($annulledDocumentId: ID!) {
        reissueableItems(annulledDocumentId: $annulledDocumentId) {
            operationDetailId
            productName
            originalQuantity
            remainingQuantity
            unitValue
            unitPrice
            discount
        }
    }
`;

// ——— Impresoras y Raspberry Pi (configuración) ———
// Schema usa camelCase: raspberryPiByBranch, printersByBranch, categoryPrintersByBranch
export const GET_PRINTERS_CONFIG = gql`
    query GetPrintersConfig($branchId: ID!) {
        raspberryPiByBranch(branchId: $branchId) {
            id
            name
            branch {
                id
            }
        }
        printersByBranch(branchId: $branchId) {
            id
            name
            code
            ipAddress
            port
            printerType
            paperWidth
            charactersPerLine
            encoding
            isKitchen
            isBar
            isCashier
            isReceipt
            isInvoice
            isActive
            raspberryPi {
                id
                name
            }
        }
        categoryPrintersByBranch(branchId: $branchId) {
            id
            priority
            isActive
            category {
                id
                name
            }
            printer {
                id
                name
            }
        }
    }
`;

/** Sincronizar con DevicePrintConfig (use_integrated_printer) — requiere resolver en GraphQL. */
export const GET_DEVICE_PRINT_INTEGRATION = gql`
    query GetDevicePrintIntegration($branchId: ID!, $deviceId: String!) {
        devicePrintIntegration(branchId: $branchId, deviceId: $deviceId) {
            useIntegratedPrinter
            useBluetoothPrinter
        }
    }
`;

export const GET_DEVICE_PRINT_CONFIGS_BY_BRANCH = gql`
    query GetDevicePrintConfigsByBranch($branchId: ID!, $isActive: Boolean) {
        devicePrintConfigsByBranch(branchId: $branchId, isActive: $isActive) {
            id
            deviceId
            deviceName
            printType
            copies
            priority
            useIntegratedPrinter
            useBluetoothPrinter
            isActive
            category {
                id
                name
            }
            printer {
                id
                name
            }
        }
    }
`;

// Aliases para compatibilidad con el componente Delivery
export const GET_DOCUMENTS_BY_BRANCH = GET_DOCUMENTS;
export const GET_CASH_REGISTERS_BY_BRANCH = GET_CASH_REGISTERS;

// Query para buscar personas (clientes/proveedores) por nombre o documento
export const SEARCH_PERSONS = gql`
    query SearchPersons($search: String!, $branchId: ID!, $limit: Int) {
        searchPersons(search: $search, branchId: $branchId, limit: $limit) {
            id
            name
            documentType
            documentNumber
            email
            phone
            address
            isSupplier
            isCustomer
            isActive
        }
    }
`;

// ── COMBOS activos (productos tipo PROMOTION con scopes para elegir componentes) ──
export const GET_ACTIVE_COMBOS = gql`
    query GetActiveCombos($branchId: ID!) {
        activeCombos(branchId: $branchId) {
            id
            code
            name
            description
            salePrice
            unitMeasure
            isActive
            productType
            subcategoryId
            subcategory {
                id
                name
                category {
                    id
                    name
                    icon
                }
            }
            asPromotion {
                id
                name
                description
                photoUrl
                promotionType
                isValidNow
                daysDisplay
                scopes {
                    id
                    label
                    scopeLabel
                    requiredQuantity
                    discountAmount
                    subcategory {
                        id
                        name
                    }
                    category {
                        id
                        name
                    }
                    product {
                        id
                        name
                        salePrice
                        productType
                        isActive
                        currentStock
                        stockMin
                        managesStock
                        subcategoryId
                        subcategory {
                            id
                            name
                        }
                    }
                }
            }
        }
    }
`;

// ── PROMOCIONES activas (descuentos, NxM, regalo) ──
export const GET_ACTIVE_PROMOTIONS = gql`
    query GetActivePromotions($branchId: ID!) {
        activePromotions(branchId: $branchId) {
            id
            name
            photoUrl
            promotionType
            discountPercent
            discountAmount
            buyQuantity
            getQuantity
            giftProduct {
                id
                name
                salePrice
                productType
                isActive
            }
            giftQuantity
            minPurchaseAmount
            appliesTo
            priority
            isValidNow
            scopes {
                id
                discountAmount
                category {
                    id
                    name
                }
                subcategory {
                    id
                    name
                }
                product {
                    id
                    name
                    salePrice
                }
            }
        }
    }
`;

// ── LISTAR TODAS LAS PROMOCIONES DE UNA SUCURSAL ──
// includeInactive=false (por defecto): solo promociones activas (venta).
// includeInactive=true: activas e inactivas (gestión).
export const GET_PROMOTIONS_BY_BRANCH = gql`
    query GetPromotionsByBranch(
        $branchId: ID!
        $includeInactive: Boolean = false
    ) {
        promotionsByBranch(
            branchId: $branchId
            includeInactive: $includeInactive
        ) {
            id
            name
            description
            photoUrl
            promotionType
            isActive
            validFrom
            validTo
            daysOfWeek
            timeFrom
            timeTo
            discountPercent
            discountAmount
            buyQuantity
            getQuantity
            giftProduct {
                id
                name
                salePrice
            }
            giftQuantity
            minPurchaseAmount
            appliesTo
            priority
            isValidNow
            daysDisplay
            scopes {
                id
                label
                scopeLabel
                requiredQuantity
                discountAmount
                subcategory {
                    id
                    name
                }
                category {
                    id
                    name
                }
                product {
                    id
                    name
                    salePrice
                    isActive
                    currentStock
                    stockMin
                    managesStock
                }
            }
        }
    }
`;

// ── DETALLE DE UNA PROMOCIÓN ──
export const GET_PROMOTION_BY_ID = gql`
    query GetPromotionById($promotionId: ID!) {
        promotionById(promotionId: $promotionId) {
            id
            name
            description
            photoUrl
            promotionType
            isActive
            validFrom
            validTo
            daysOfWeek
            timeFrom
            timeTo
            discountPercent
            discountAmount
            buyQuantity
            getQuantity
            giftProduct {
                id
                name
                salePrice
            }
            giftQuantity
            minPurchaseAmount
            appliesTo
            priority
            isValidNow
            daysDisplay
            comboProduct {
                id
                salePrice
            }
            scopes {
                id
                label
                scopeLabel
                requiredQuantity
                discountAmount
                subcategory {
                    id
                    name
                }
                category {
                    id
                    name
                }
                product {
                    id
                    name
                    salePrice
                    isActive
                    currentStock
                    stockMin
                    managesStock
                }
            }
        }
    }
`;

// -- COCINA: Items pendientes de preparación --
export const GET_PENDING_KITCHEN_ITEMS = gql`
    query GetPendingKitchenItems($branchId: ID!, $userId: ID!) {
        pendingKitchenItems(branchId: $branchId, userId: $userId) {
            id
            quantity
            preparedQuantity
            notes
            createdAt
            productName
            productId
            operationId
            isPrepared
            isCanceled
            operation {
                id
                order
                serviceType
                table {
                    id
                    name
                    floor {
                        id
                        name
                    }
                }
                user {
                    firstName
                    lastName
                }
            }
            product {
                id
                name
                preparationTime
                subcategory {
                    id
                    name
                    category {
                        id
                        name
                        color
                    }
                }
            }
            createdBy {
                firstName
                lastName
            }
            comboComponents {
                id
                productName
                categoryId
                quantity
                isPrepared
                isCanceled
            }
        }
    }
`;

// -- COCINA: Login de cocinero --
export const KITCHEN_LOGIN = gql`
    mutation KitchenLogin(
        $dni: String!
        $password: String!
        $deviceId: String!
    ) {
        kitchenLogin(dni: $dni, password: $password, deviceId: $deviceId) {
            success
            message
            token
            user {
                id
                dni
                firstName
                lastName
                role
                fullName
            }
            branch {
                id
                name
                isKitchenDisplay
            }
            displayCategories {
                id
                name
                color
            }
            permissions
        }
    }
`;

// Lista en vivo de sucursales activas de una empresa (no depende de
// companyData.availableBranches, que solo se carga una vez en el login de
// empresa y no se refresca con un simple logout/login de usuario).
export const GET_BRANCHES_BY_COMPANY = gql`
    query GetBranchesByCompany($companyId: ID!) {
        branchesByCompany(companyId: $companyId) {
            id
            name
            address
            phone
        }
    }
`;

// ==============================================
// ALMACENES (Warehouse) — requiere Company.usesWarehouses
// ==============================================
export const GET_WAREHOUSES_BY_BRANCH = gql`
    query GetWarehousesByBranch($branchId: ID!, $includeInactive: Boolean) {
        warehousesByBranch(branchId: $branchId, includeInactive: $includeInactive) {
            id
            name
            isActive
            isDefaultPurchase
            isDefaultSale
            createdAt
        }
    }
`;

export const GET_STOCKS_BY_WAREHOUSE = gql`
    query GetStocksByWarehouse($warehouseId: ID!) {
        stocksByWarehouse(warehouseId: $warehouseId) {
            id
            currentQuantity
            averageCost
            reservedQuantity
            availableQuantity
            isLowStock
            product {
                id
                code
                name
                unitMeasure
                productType
                stockMin
                stockMax
                masterIngredient {
                    id
                }
            }
        }
    }
`;

// ==============================================
// INGREDIENTES MAESTROS (MasterIngredient) — requiere Company.usesMasterIngredients
// ==============================================
export const GET_MASTER_INGREDIENTS_BY_COMPANY = gql`
    query GetMasterIngredientsByCompany($includeInactive: Boolean) {
        masterIngredientsByCompany(includeInactive: $includeInactive) {
            id
            name
            unitMeasure
            isActive
        }
    }
`;

// Listado de ingredientes maestros con sus vinculaciones (productos de cada
// sucursal e identidad del conglomerado). Separada de
// GET_MASTER_INGREDIENTS_BY_COMPANY para no cargar estos datos en los modales de
// transferencia, que solo necesitan id/nombre/unidad.
export const GET_MASTER_INGREDIENTS_WITH_LINKS = gql`
    query GetMasterIngredientsWithLinks($includeInactive: Boolean) {
        masterIngredientsByCompany(includeInactive: $includeInactive) {
            id
            name
            unitMeasure
            isActive
            conglomerateIngredient {
                id
                name
                unitMeasure
            }
            branchProducts {
                id
                code
                name
                isActive
                branch {
                    id
                    name
                }
            }
        }
    }
`;

// Productos de una sucursal candidatos a vincular a un MasterIngredient (INGREDIENT/BEVERAGE).
// Query acotada y separada de GET_PRODUCTS (muy reusada en otras pantallas) para no tocarla.
export const GET_PRODUCTS_FOR_MASTER_INGREDIENT_LINK = gql`
    query GetProductsForMasterIngredientLink($branchId: ID!) {
        products(branchId: $branchId) {
            id
            code
            name
            productType
            unitMeasure
            isActive
            currentStock
            masterIngredient {
                id
                name
            }
        }
    }
`;

// ==============================================
// TRANSFERENCIAS ENTRE SUCURSALES (WarehouseTransfer) — requiere Company.usesMasterIngredients
// ==============================================
const WAREHOUSE_TRANSFER_FIELDS = `
    id
    status
    quantitySent
    quantityReceived
    unitCost
    notesSent
    notesReceived
    notesCancelled
    sentAt
    receivedAt
    cancelledAt
    masterIngredient {
        id
        name
        unitMeasure
    }
    fromWarehouse {
        id
        name
        branch {
            id
            name
        }
    }
    toWarehouse {
        id
        name
        branch {
            id
            name
        }
    }
    fromProduct {
        id
        code
        name
    }
    toProduct {
        id
        code
        name
    }
    sentBy {
        id
        fullName
    }
    receivedBy {
        id
        fullName
    }
    cancelledBy {
        id
        fullName
    }
    note {
        id
        folio
        motive
        driverName
        vehiclePlate
        notes
        sentAt
        sentBy {
            id
            fullName
        }
        fromBranch {
            id
            name
        }
    }
    inNote {
        id
        folio
    }
`;

export const GET_PENDING_WAREHOUSE_TRANSFERS_BY_BRANCH = gql`
    query GetPendingWarehouseTransfersByBranch($branchId: ID!) {
        pendingWarehouseTransfersByBranch(branchId: $branchId) {
            ${WAREHOUSE_TRANSFER_FIELDS}
        }
    }
`;

export const GET_WAREHOUSE_TRANSFERS_BY_BRANCH = gql`
    query GetWarehouseTransfersByBranch($branchId: ID!) {
        warehouseTransfersByBranch(branchId: $branchId) {
            ${WAREHOUSE_TRANSFER_FIELDS}
        }
    }
`;

// Notas de SALIDA (folio TR-XXXX) despachadas desde una sucursal, con sus ítems.
// Se usan para el historial por documento y para regenerar el PDF de la nota.
const WAREHOUSE_TRANSFER_OUT_NOTE_FIELDS = `
    id
    folio
    motive
    driverName
    vehiclePlate
    notes
    sentAt
    createdAt
    company {
        id
        denomination
        commercialName
        ruc
        logo
    }
    fromBranch {
        id
        name
        address
        phone
    }
    toBranch {
        id
        name
        address
        phone
    }
    sentBy {
        id
        fullName
    }
    inNote {
        id
        folio
        receivedAt
        receivedBy {
            id
            fullName
        }
    }
    transfers {
        id
        status
        quantitySent
        quantityReceived
        notesSent
        notesReceived
        notesCancelled
        masterIngredient {
            id
            name
            unitMeasure
        }
        fromProduct {
            id
            code
            name
            unitMeasure
        }
        toProduct {
            id
            code
            name
            unitMeasure
        }
        fromWarehouse {
            id
            name
        }
        toWarehouse {
            id
            name
        }
        sentBy {
            id
            fullName
        }
        receivedBy {
            id
            fullName
        }
    }
`;

export const GET_WAREHOUSE_TRANSFER_OUT_NOTES_BY_BRANCH = gql`
    query GetWarehouseTransferOutNotesByBranch($branchId: ID!) {
        warehouseTransferOutNotesByBranch(branchId: $branchId) {
            ${WAREHOUSE_TRANSFER_OUT_NOTE_FIELDS}
        }
    }
`;

// Notas de ENTRADA (folio TRE-XXXX) recibidas en una sucursal, con sus ítems y
// la nota de salida que las originó.
const WAREHOUSE_TRANSFER_IN_NOTE_FIELDS = `
    id
    folio
    receivedAt
    notes
    company {
        id
        denomination
        commercialName
        ruc
        logo
    }
    receivedBy {
        id
        fullName
    }
    outNote {
        id
        folio
        motive
        driverName
        vehiclePlate
        notes
        sentAt
        company {
            id
            denomination
            commercialName
            ruc
            logo
        }
        fromBranch {
            id
            name
            address
            phone
        }
        toBranch {
            id
            name
            address
            phone
        }
        sentBy {
            id
            fullName
        }
        transfers {
            id
            status
            quantitySent
            quantityReceived
            notesCancelled
            masterIngredient {
                id
                name
                unitMeasure
            }
            fromProduct {
                id
                code
                name
                unitMeasure
            }
            toProduct {
                id
                code
                name
                unitMeasure
            }
        }
    }
    transfers {
        id
        status
        quantitySent
        quantityReceived
        notesReceived
        notesCancelled
        masterIngredient {
            id
            name
            unitMeasure
        }
        fromProduct {
            id
            code
            name
            unitMeasure
        }
        toProduct {
            id
            code
            name
            unitMeasure
        }
        receivedBy {
            id
            fullName
        }
    }
`;

export const GET_WAREHOUSE_TRANSFER_IN_NOTES_BY_BRANCH = gql`
    query GetWarehouseTransferInNotesByBranch($branchId: ID!) {
        warehouseTransferInNotesByBranch(branchId: $branchId) {
            ${WAREHOUSE_TRANSFER_IN_NOTE_FIELDS}
        }
    }
`;

// ==============================================
// TRANSFERENCIAS INTERNAS (entre almacenes de la MISMA sucursal) — folio TRI-XXXX
// ==============================================

// Campos de la nota interna: se reutilizan en la mutación y en el historial.
export const INTERNAL_TRANSFER_NOTE_FIELDS = `
    id
    folio
    motive
    notes
    createdAt
    company {
        id
        denomination
        commercialName
        ruc
        logo
    }
    branch {
        id
        name
        address
        phone
    }
    fromWarehouse {
        id
        name
    }
    toWarehouse {
        id
        name
    }
    createdBy {
        id
        fullName
    }
    items {
        id
        quantity
        unitCost
        product {
            id
            code
            name
            unitMeasure
        }
    }
`;

export const GET_INTERNAL_TRANSFER_NOTES_BY_BRANCH = gql`
    query GetInternalTransferNotesByBranch($branchId: ID!) {
        warehouseInternalTransferNotesByBranch(branchId: $branchId) {
            ${INTERNAL_TRANSFER_NOTE_FIELDS}
        }
    }
`;

// ==============================================
// TRANSFERENCIAS ENTRE EMPRESAS DEL CONGLOMERADO (ConglomerateTransferItem) —
// requiere Company.usesConglomerateTransfers + Company.conglomerate
// ==============================================

// Otras empresas del mismo conglomerado que la propia (para elegir destino al enviar).
export const GET_COMPANIES_IN_MY_CONGLOMERATE = gql`
    query GetCompaniesInMyConglomerate {
        companiesInMyConglomerate {
            id
            denomination
            commercialName
            ruc
        }
    }
`;

const CONGLOMERATE_TRANSFER_ITEM_FIELDS = `
    id
    status
    quantitySent
    quantityReceived
    unitCost
    notesSent
    notesReceived
    notesCancelled
    sentAt
    receivedAt
    cancelledAt
    fromMasterIngredient {
        id
        name
        unitMeasure
    }
    toMasterIngredient {
        id
        name
        unitMeasure
    }
    fromProduct {
        id
        code
        name
    }
    toProduct {
        id
        code
        name
    }
    outNote {
        id
        folio
        motive
        driverName
        vehiclePlate
        notes
        company {
            id
            denomination
            commercialName
        }
        toCompany {
            id
            denomination
            commercialName
        }
        fromBranch {
            id
            name
        }
        toBranch {
            id
            name
        }
    }
    sentBy {
        id
        fullName
    }
    receivedBy {
        id
        fullName
    }
    cancelledBy {
        id
        fullName
    }
`;

export const GET_PENDING_CONGLOMERATE_TRANSFERS_BY_BRANCH = gql`
    query GetPendingConglomerateTransfersByBranch($branchId: ID!) {
        pendingConglomerateTransfersByBranch(branchId: $branchId) {
            ${CONGLOMERATE_TRANSFER_ITEM_FIELDS}
        }
    }
`;

export const GET_CONGLOMERATE_TRANSFER_ITEMS_BY_BRANCH = gql`
    query GetConglomerateTransferItemsByBranch($branchId: ID!) {
        conglomerateTransferItemsByBranch(branchId: $branchId) {
            ${CONGLOMERATE_TRANSFER_ITEM_FIELDS}
        }
    }
`;

// Notas de SALIDA (folio TRC-XXXX) despachadas desde una sucursal hacia OTRA empresa
// del conglomerado, con sus ítems. Mismo propósito que WAREHOUSE_TRANSFER_OUT_NOTE_FIELDS
// pero cruzando dos empresas: cada lado trae su propia razón social/RUC para el PDF.
const CONGLOMERATE_TRANSFER_OUT_NOTE_FIELDS = `
    id
    folio
    motive
    driverName
    vehiclePlate
    notes
    sentAt
    createdAt
    company {
        id
        denomination
        commercialName
        ruc
        logo
    }
    toCompany {
        id
        denomination
        commercialName
        ruc
        logo
    }
    fromBranch {
        id
        name
        address
        phone
    }
    toBranch {
        id
        name
        address
        phone
    }
    sentBy {
        id
        fullName
    }
    inNote {
        id
        folio
        receivedAt
        receivedBy {
            id
            fullName
        }
    }
    items {
        id
        status
        quantitySent
        quantityReceived
        notesSent
        notesReceived
        notesCancelled
        fromMasterIngredient {
            id
            name
            unitMeasure
        }
        toMasterIngredient {
            id
            name
            unitMeasure
        }
        fromProduct {
            id
            code
            name
            unitMeasure
        }
        toProduct {
            id
            code
            name
            unitMeasure
        }
        sentBy {
            id
            fullName
        }
        receivedBy {
            id
            fullName
        }
    }
`;

export const GET_CONGLOMERATE_TRANSFER_OUT_NOTES_BY_BRANCH = gql`
    query GetConglomerateTransferOutNotesByBranch($branchId: ID!) {
        conglomerateTransferOutNotesByBranch(branchId: $branchId) {
            ${CONGLOMERATE_TRANSFER_OUT_NOTE_FIELDS}
        }
    }
`;

// Notas de ENTRADA (folio TRCE-XXXX) recibidas en una sucursal desde OTRA empresa del
// conglomerado, con sus ítems y la nota de salida que las originó.
const CONGLOMERATE_TRANSFER_IN_NOTE_FIELDS = `
    id
    folio
    receivedAt
    notes
    company {
        id
        denomination
        commercialName
        ruc
        logo
    }
    receivedBy {
        id
        fullName
    }
    outNote {
        id
        folio
        motive
        driverName
        vehiclePlate
        notes
        sentAt
        company {
            id
            denomination
            commercialName
            ruc
            logo
        }
        toCompany {
            id
            denomination
            commercialName
            ruc
            logo
        }
        fromBranch {
            id
            name
            address
            phone
        }
        toBranch {
            id
            name
            address
            phone
        }
        sentBy {
            id
            fullName
        }
        items {
            id
            status
            quantitySent
            quantityReceived
            notesCancelled
            fromMasterIngredient {
                id
                name
                unitMeasure
            }
            toMasterIngredient {
                id
                name
                unitMeasure
            }
            fromProduct {
                id
                code
                name
                unitMeasure
            }
            toProduct {
                id
                code
                name
                unitMeasure
            }
        }
    }
    items {
        id
        status
        quantitySent
        quantityReceived
        notesReceived
        notesCancelled
        fromMasterIngredient {
            id
            name
            unitMeasure
        }
        toMasterIngredient {
            id
            name
            unitMeasure
        }
        fromProduct {
            id
            code
            name
            unitMeasure
        }
        toProduct {
            id
            code
            name
            unitMeasure
        }
        receivedBy {
            id
            fullName
        }
    }
`;

export const GET_CONGLOMERATE_TRANSFER_IN_NOTES_BY_BRANCH = gql`
    query GetConglomerateTransferInNotesByBranch($branchId: ID!) {
        conglomerateTransferInNotesByBranch(branchId: $branchId) {
            ${CONGLOMERATE_TRANSFER_IN_NOTE_FIELDS}
        }
    }
`;

// ==============================================
// CATÁLOGO DE IDENTIDAD DEL CONGLOMERADO (ConglomerateIngredient)
// Solo lo administra la empresa master del conglomerado. Los maestros de TODAS las
// empresas del grupo se vinculan a una identidad común y con eso se resuelven las
// transferencias entre empresas (sin mapeos par-a-par).
// ==============================================

// Query liviana: solo sirve para saber si mostrar la pestaña del catálogo (canManage).
export const GET_CONGLOMERATE_CATALOG_ACCESS = gql`
    query GetConglomerateCatalogAccess {
        conglomerateCatalogAccess {
            canManage
            isMasterCompany
            masterCompanyId
            masterCompanyName
            blockedReason
        }
    }
`;

const CONGLOMERATE_CATALOG_MASTER_FIELDS = `
    id
    name
    unitMeasure
    isActive
    company {
        id
        denomination
        commercialName
    }
`;

export const GET_CONGLOMERATE_CATALOG = gql`
    query GetConglomerateCatalog {
        conglomerateCatalog {
            conglomerateId
            conglomerateName
            masterCompanyId
            masterCompanyName
            isMasterCompany
            canManage
            blockedReason
            ingredients {
                id
                name
                unitMeasure
                isActive
                masterIngredients {
                    ${CONGLOMERATE_CATALOG_MASTER_FIELDS}
                }
            }
            unlinkedMasters {
                ${CONGLOMERATE_CATALOG_MASTER_FIELDS}
            }
        }
    }
`;

export const GET_COMPANY_DASHBOARD = gql`
    query GetCompanyDashboard(
        $companyId: ID!
        $startDate: Date!
        $endDate: Date!
    ) {
        companyDashboard(
            companyId: $companyId
            startDate: $startDate
            endDate: $endDate
        ) {
            companyId
            startDate
            endDate
            totalExpenses
            salesByDay {
                date
                amount
            }
            topProducts {
                productId
                code
                name
                quantity
            }
            summary {
                totalDocuments
                totalAmount
                totalCash
                totalYape
                totalPlin
                totalCard
                totalTransfer
                totalRappi
                totalPedidoYa
                totalLlamaFood
                totalCredito
                totalOthers
            }
            branches {
                branchId
                branchName
                expensesTotal
                productsSoldQuantity
                salesByDay {
                    date
                    amount
                }
                topProduct {
                    productId
                    code
                    name
                    quantity
                }
                paymentSummary {
                    totalDocuments
                    totalAmount
                    totalCash
                    totalYape
                    totalPlin
                    totalCard
                    totalTransfer
                    totalRappi
                    totalPedidoYa
                    totalLlamaFood
                    totalCredito
                    totalOthers
                }
            }
        }
    }
`;

// Celulares vinculados y yapeos de las últimas 24 horas
export const GET_YAPE_LINKABLE_PAYMENTS = gql`
    query GetYapeLinkablePayments($receiptId: ID!) {
        yapeLinkablePayments(receiptId: $receiptId) {
            id
            amount
            paidAt
            place
            order
            document
        }
    }
`;

export const GET_YAPE_INBOX = gql`
    query GetYapeInbox($branchId: ID!) {
        yapeInbox(branchId: $branchId) {
            devices {
                id
                name
                holderName
                holderPhoneEnd
                linkedBy
                lastSeenAt
            }
            receipts {
                id
                payerName
                amount
                securityCode
                receivedAt
                status
                released
                order
            }
        }
    }
`;
