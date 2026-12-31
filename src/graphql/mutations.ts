import { gql } from "@apollo/client";
import { INTERNAL_TRANSFER_NOTE_FIELDS } from "./queries";

// Mutación para login de empresa (primer paso)
export const COMPANY_LOGIN = gql`
    mutation CompanyLogin($ruc: String!, $email: String!, $password: String!) {
        companyLogin(ruc: $ruc, email: $email, password: $password) {
            success
            message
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
            branch {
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
                    }
                }
                categories {
                    id
                    name
                    description
                    #icon
                    #color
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
            companyLogoBase64
            branchLogoBase64
            availableBranches {
                id
                name
                address
                igvPercentage
                taxAffectationType
                isPayment
                isBilling
                isDelivery
            }
        }
    }
`;

/** Renueva el access token (graphql_jwt). Argumento `token` = refreshToken guardado en login. */
export const REFRESH_TOKEN = gql`
    mutation RefreshToken($token: String!) {
        refreshToken(token: $token) {
            token
            refreshExpiresIn
            payload
        }
    }
`;

export const USER_LOGIN = gql`
    mutation UserLogin(
        $dni: String!
        $password: String!
        $branchId: ID
        $deviceId: String!
        $totpCode: String
    ) {
        userLogin(
            dni: $dni
            password: $password
            branchId: $branchId
            deviceId: $deviceId
            totpCode: $totpCode
        ) {
            success
            message
            token
            refreshToken
            user {
                id
                dni
                firstName
                lastName
                fullName
                role
                isSupport
            }
            userPhotoBase64
            branch {
                id
                serial
                name
                address
                phone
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
                printCancellations
                requireWaiterPassword
            }
            deviceRegistered
        }
    }
`;

export const WEB_LOGIN = gql`
    mutation WebLogin($ruc: String!, $usuario: String!, $password: String!) {
        webLogin(ruc: $ruc, usuario: $usuario, password: $password) {
            success
            message
            token
            refreshToken
            tokenExpiresAt
            refreshExpiresAt
            webDeviceRegistered
            user {
                id
                dni
                email
                fullName
                role
            }
            branch {
                id
                name
                igvPercentage
                taxAffectationType
            }
            company {
                id
                ruc
                denomination
            }
            permissions
        }
    }
`;

// Mutación para crear piso
export const CREATE_FLOOR = gql`
    mutation CreateFloor(
        $branchId: ID!
        $name: String!
        $capacity: Int
        $order: Int
    ) {
        createFloor(
            branchId: $branchId
            name: $name
            capacity: $capacity
            order: $order
        ) {
            success
            message
            floor {
                id
                name
                capacity
                order
            }
        }
    }
`;

// Mutación para crear mesa
export const CREATE_TABLE = gql`
    mutation CreateTable(
        $floorId: ID!
        $name: String!
        $shape: String
        $positionX: Float
        $positionY: Float
        $capacity: Int
    ) {
        createTable(
            floorId: $floorId
            name: $name
            shape: $shape
            positionX: $positionX
            positionY: $positionY
            capacity: $capacity
        ) {
            success
            message
            table {
                id
                name
                shape
                positionX
                positionY
                capacity
            }
        }
    }
`;

// Mutación para actualizar piso
export const UPDATE_FLOOR = gql`
    mutation UpdateFloor(
        $floorId: ID!
        $name: String
        $capacity: Int
        $order: Int
        $isActive: Boolean
    ) {
        updateFloor(
            floorId: $floorId
            name: $name
            capacity: $capacity
            order: $order
            isActive: $isActive
        ) {
            success
            message
            floor {
                id
                name
                capacity
                order
                isActive
            }
        }
    }
`;

// Mutación para actualizar mesa (no incluye status; usar updateTableStatus)
export const UPDATE_TABLE = gql`
    mutation UpdateTable(
        $tableId: ID!
        $name: String
        $shape: String
        $positionX: Float
        $positionY: Float
        $capacity: Int
        $isActive: Boolean
    ) {
        updateTable(
            tableId: $tableId
            name: $name
            shape: $shape
            positionX: $positionX
            positionY: $positionY
            capacity: $capacity
            isActive: $isActive
        ) {
            success
            message
            table {
                id
                name
                shape
                positionX
                positionY
                capacity
                isActive
            }
        }
    }
`;

/** Reserva sin adelanto (también la aceptan los servidores sin `depositMethod`). */
export const CONFIRM_TABLE_RESERVATION = gql`
    mutation ConfirmTableReservation(
        $branchId: ID!
        $tableId: ID!
        $userId: ID!
        $scheduledAt: String!
        $guestName: String!
        $guestPhone: String
        $guestCount: Int
        $notes: String
    ) {
        confirmTableReservation(
            branchId: $branchId
            tableId: $tableId
            userId: $userId
            scheduledAt: $scheduledAt
            guestName: $guestName
            guestPhone: $guestPhone
            guestCount: $guestCount
            notes: $notes
        ) {
            success
            message
            reservation {
                id
            }
        }
    }
`;

/** El adelanto entra a caja al confirmar, con el método indicado. */
export const CONFIRM_TABLE_RESERVATION_WITH_DEPOSIT = gql`
    mutation ConfirmTableReservationWithDeposit(
        $branchId: ID!
        $tableId: ID!
        $userId: ID!
        $scheduledAt: String!
        $guestName: String!
        $guestPhone: String
        $guestCount: Int
        $notes: String
        $depositAmount: Decimal!
        $depositMethod: String!
    ) {
        confirmTableReservation(
            branchId: $branchId
            tableId: $tableId
            userId: $userId
            scheduledAt: $scheduledAt
            guestName: $guestName
            guestPhone: $guestPhone
            guestCount: $guestCount
            notes: $notes
            depositAmount: $depositAmount
            depositMethod: $depositMethod
        ) {
            success
            message
            reservation {
                id
            }
        }
    }
`;

/** Lo que no se envía queda igual; el adelanto sigue en la misma reserva. */
export const UPDATE_TABLE_RESERVATION = gql`
    mutation UpdateTableReservation(
        $branchId: ID!
        $reservationId: ID!
        $tableId: ID
        $scheduledAt: String
        $guestPhone: String
        $guestCount: Int
        $notes: String
    ) {
        updateTableReservation(
            branchId: $branchId
            reservationId: $reservationId
            tableId: $tableId
            scheduledAt: $scheduledAt
            guestPhone: $guestPhone
            guestCount: $guestCount
            notes: $notes
        ) {
            success
            message
            reservation {
                id
            }
        }
    }
`;

export const CANCEL_TABLE_RESERVATION = gql`
    mutation CancelTableReservation(
        $branchId: ID!
        $reservationId: ID!
        $userId: ID!
        $reason: String
    ) {
        cancelTableReservation(
            branchId: $branchId
            reservationId: $reservationId
            userId: $userId
            reason: $reason
        ) {
            success
            message
        }
    }
`;

/** Cancela una reserva con adelanto en caja: se devuelve (egreso) o se retiene. */
export const CANCEL_TABLE_RESERVATION_WITH_DEPOSIT = gql`
    mutation CancelTableReservationWithDeposit(
        $branchId: ID!
        $reservationId: ID!
        $userId: ID!
        $reason: String
        $refundDeposit: Boolean!
    ) {
        cancelTableReservation(
            branchId: $branchId
            reservationId: $reservationId
            userId: $userId
            reason: $reason
            refundDeposit: $refundDeposit
        ) {
            success
            message
        }
    }
`;

/** Cierra la reserva porque el cliente no llegó; refundDeposit solo si hay adelanto en caja. */
export const MARK_TABLE_RESERVATION_NO_SHOW = gql`
    mutation MarkTableReservationNoShow(
        $branchId: ID!
        $reservationId: ID!
        $userId: ID!
        $reason: String
        $refundDeposit: Boolean
    ) {
        cancelTableReservation(
            branchId: $branchId
            reservationId: $reservationId
            userId: $userId
            reason: $reason
            refundDeposit: $refundDeposit
            noShow: true
        ) {
            success
            message
        }
    }
`;

export const SEAT_TABLE_RESERVATION = gql`
    mutation SeatTableReservation(
        $branchId: ID!
        $reservationId: ID!
        $userId: ID!
    ) {
        seatTableReservation(
            branchId: $branchId
            reservationId: $reservationId
            userId: $userId
        ) {
            success
            message
            operation {
                id
            }
            reservation {
                id
            }
        }
    }
`;

// Mutación para actualizar el estado de una mesa
export const UPDATE_TABLE_STATUS = gql`
    mutation UpdateTableStatus($tableId: ID!, $status: String!, $userId: ID) {
        updateTableStatus(tableId: $tableId, status: $status, userId: $userId) {
            success
            message
            table {
                id
                name
                status
                currentOperationId
                occupiedById
                userName
                capacity
                shape
                positionX
                positionY
            }
        }
    }
`;

/** Candado de sesión por mesa (coincide con Arguments: table_id, user_id en Django). */
export const CLAIM_TABLE_SESSION_LOCK = gql`
    mutation ClaimTableSessionLock($tableId: ID!, $userId: ID!) {
        claimTableSessionLock(tableId: $tableId, userId: $userId) {
            success
            message
        }
    }
`;

export const RENEW_TABLE_SESSION_LOCK = gql`
    mutation RenewTableSessionLock($tableId: ID!, $userId: ID!) {
        renewTableSessionLock(tableId: $tableId, userId: $userId) {
            success
            message
        }
    }
`;

export const RELEASE_TABLE_SESSION_LOCK = gql`
    mutation ReleaseTableSessionLock($tableId: ID!, $userId: ID!) {
        releaseTableSessionLock(tableId: $tableId, userId: $userId) {
            success
            message
        }
    }
`;

// Mutación para crear una operación (orden)
export const CREATE_OPERATION = gql`
    mutation CreateOperation(
        $branchId: ID!
        $tableId: ID
        $userId: ID
        $personId: ID
        $operationType: String!
        $serviceType: String
        $status: String
        $notes: String
        $details: [OperationDetailInput!]!
        $deviceId: String
        $subtotal: Float
        $igvAmount: Float
        $igvPercentage: Float
        $total: Float
        $deliveryAddress: String
        $deliveryLatitude: Float
        $deliveryLongitude: Float
        $operationDate: String
        $shouldPrint: Boolean
    ) {
        createOperation(
            branchId: $branchId
            tableId: $tableId
            userId: $userId
            personId: $personId
            operationType: $operationType
            serviceType: $serviceType
            status: $status
            notes: $notes
            details: $details
            deviceId: $deviceId
            subtotal: $subtotal
            igvAmount: $igvAmount
            igvPercentage: $igvPercentage
            total: $total
            deliveryAddress: $deliveryAddress
            deliveryLatitude: $deliveryLatitude
            deliveryLongitude: $deliveryLongitude
            operationDate: $operationDate
            shouldPrint: $shouldPrint
        ) {
            operation {
                id
                order
                operationType
                operationDate
                serviceType
                status
                subtotal
                igvAmount
                igvPercentage
                total
                deliveryAddress
                deliveryLatitude
                deliveryLongitude
                notes
                tableId
                userId
                personId
                branchId
                details {
                    id
                    quantity
                    unitMeasure
                    unitValue
                    unitPrice
                    total
                    notes
                    productId
                    preparedAt
                    preparedById
                    productCode
                    productName
                    productDescription
                    isPrepared
                    isPrinted
                    printedAt
                    createdAt
                    promoInfo
                    comboComponents {
                        id
                        productId
                        productName
                        quantity
                    }
                }
            }
            success
            message
        }
    }
`;

export const ADD_ITEMS_TO_OPERATION = gql`
    mutation AddItemsToOperation(
        $operationId: ID!
        $details: [OperationDetailInput!]!
        $deviceId: String!
        $userId: ID
    ) {
        addItemsToOperation(
            operationId: $operationId
            details: $details
            deviceId: $deviceId
            userId: $userId
        ) {
            success
            message
            newDetailIds
            operation {
                id
                order
                status
                total
                details {
                    id
                    quantity
                    unitMeasure
                    unitValue
                    unitPrice
                    total
                    notes
                    productId
                    preparedAt
                    preparedById
                    productCode
                    productName
                    productDescription
                    isPrepared
                    isPrinted
                    printedAt
                    createdAt
                    promoInfo
                    comboComponents {
                        id
                        productId
                        productName
                        quantity
                    }
                }
            }
        }
    }
`;

// Mutación para crear documento emitido (pago)
export const CREATE_ISSUED_DOCUMENT = gql`
    mutation CreateIssuedDocument(
        $operationId: ID!
        $branchId: ID!
        $documentId: ID!
        $serial: String!
        $personId: ID
        $userId: ID!
        $emissionDate: Date!
        $emissionTime: Time!
        $currency: String!
        $exchangeRate: Float!
        $itemsTotalDiscount: Float!
        $globalDiscount: Float!
        $globalDiscountPercent: Float!
        $totalDiscount: Float!
        $globalDiscountOnTotal: Float
        $igvPercent: Float!
        $igvAmount: Float!
        $totalTaxable: Float!
        $totalUnaffected: Float!
        $totalExempt: Float!
        $totalFree: Float!
        $totalAmount: Float!
        $items: [IssuedDocumentItemInput!]!
        $payments: [PaymentInput!]!
        $notes: String
        $tableId: ID
        $deviceId: String
        $printerId: ID
        $shouldPrint: Boolean
        $useReservationDeposit: Boolean
    ) {
        createIssuedDocument(
            operationId: $operationId
            branchId: $branchId
            documentId: $documentId
            serial: $serial
            personId: $personId
            userId: $userId
            emissionDate: $emissionDate
            emissionTime: $emissionTime
            currency: $currency
            exchangeRate: $exchangeRate
            itemsTotalDiscount: $itemsTotalDiscount
            globalDiscount: $globalDiscount
            globalDiscountPercent: $globalDiscountPercent
            totalDiscount: $totalDiscount
            globalDiscountOnTotal: $globalDiscountOnTotal
            igvPercent: $igvPercent
            igvAmount: $igvAmount
            totalTaxable: $totalTaxable
            totalUnaffected: $totalUnaffected
            totalExempt: $totalExempt
            totalFree: $totalFree
            totalAmount: $totalAmount
            items: $items
            payments: $payments
            notes: $notes
            useReservationDeposit: $useReservationDeposit
            tableId: $tableId
            deviceId: $deviceId
            printerId: $printerId
            shouldPrint: $shouldPrint
        ) {
            success
            message
            wasCompleted
            wasTableFreed
            printLocally
            printViaBluetooth
            documentData
            issuedDocument {
                id
                serial
                number
            }
            operation {
                id
                status
            }
            table {
                id
                status
                currentOperationId
                occupiedById
                userName
            }
        }
    }
`;

// Mutación para enviar mensaje broadcast
export const SEND_BROADCAST_MESSAGE = gql`
    mutation SendBroadcastMessage(
        $branchId: ID!
        $senderId: ID!
        $message: String!
        $recipients: String!
    ) {
        sendBroadcastMessage(
            branchId: $branchId
            senderId: $senderId
            message: $message
            recipients: $recipients
        ) {
            success
            message
            broadcastMessage {
                id
                message
                recipients
                createdAt
                sender {
                    id
                    fullName
                }
            }
        }
    }
`;

// Mutación para marcar mensaje broadcast como leído
export const MARK_MESSAGE_READ = gql`
    mutation MarkMessageRead($messageId: ID!) {
        markMessageRead(messageId: $messageId) {
            success
            message
        }
    }
`;

// Mutación para cambiar la mesa de una operación
export const CHANGE_OPERATION_TABLE = gql`
    mutation ChangeOperationTable(
        $operationId: ID!
        $newTableId: ID!
        $branchId: ID!
    ) {
        changeOperationTable(
            operationId: $operationId
            newTableId: $newTableId
            branchId: $branchId
        ) {
            success
            message
            operation {
                id
                order
                status
            }
            oldTable {
                id
                name
                status
            }
            newTable {
                id
                name
                status
                occupiedById
                userName
                currentOperationId
            }
        }
    }
`;

// Mutación para actualizar la observación general de una operación (mesa)
export const UPDATE_OPERATION_NOTES = gql`
    mutation UpdateOperationNotes(
        $operationId: ID!
        $branchId: ID!
        $notes: String!
    ) {
        updateOperationNotes(
            operationId: $operationId
            branchId: $branchId
            notes: $notes
        ) {
            success
            message
            operation {
                id
                notes
            }
            table {
                id
                name
                status
                currentOperationId
            }
        }
    }
`;

// Mutación para cambiar el mozo de una operación
export const CHANGE_OPERATION_USER = gql`
    mutation ChangeOperationUser(
        $operationId: ID!
        $newUserId: ID!
        $branchId: ID!
    ) {
        changeOperationUser(
            operationId: $operationId
            newUserId: $newUserId
            branchId: $branchId
        ) {
            success
            message
            operation {
                id
                order
                status
            }
            table {
                id
                name
                status
                occupiedById
                userName
                currentOperationId
            }
        }
    }
`;

// Mutación para transferir items (platos) entre mesas
export const TRANSFER_ITEMS = gql`
    mutation TransferItems(
        $fromOperationId: ID!
        $toTableId: ID!
        $detailIds: [ID!]!
        $branchId: ID!
        $createNewOperation: Boolean
    ) {
        transferItems(
            fromOperationId: $fromOperationId
            toTableId: $toTableId
            detailIds: $detailIds
            branchId: $branchId
            createNewOperation: $createNewOperation
        ) {
            success
            message
            fromOperation {
                id
                order
                status
                tableId
                userId
                branchId
                details {
                    id
                    quantity
                    unitMeasure
                    unitValue
                    unitPrice
                    total
                    notes
                    productId
                    productName
                    isPrepared
                    isPrinted
                    isCanceled
                }
            }
            toOperation {
                id
                order
                status
                tableId
                userId
                branchId
                details {
                    id
                    quantity
                    unitMeasure
                    unitPrice
                    unitValue
                    total
                    notes
                    productId
                    productName
                    isPrepared
                    isPrinted
                }
            }
            oldTable {
                id
                name
                status
                occupiedById
                userName
                currentOperationId
            }
            newTable {
                id
                name
                status
                occupiedById
                userName
                currentOperationId
            }
        }
    }
`;

// Mutación para cancelar un detalle de operación
export const CANCEL_OPERATION_DETAIL = gql`
    mutation CancelOperationDetail(
        $detailId: ID!
        $quantity: Float
        $userId: ID!
        $deviceId: String
        $cancellationReason: String!
    ) {
        cancelOperationDetail(
            detailId: $detailId
            quantity: $quantity
            userId: $userId
            deviceId: $deviceId
            cancellationReason: $cancellationReason
        ) {
            success
            message
            detail {
                id
                quantity
                isCanceled
            }
            operationCancelled
        }
    }
`;

// Mutación para cancelar una operación completa
export const CANCEL_OPERATION = gql`
    mutation CancelOperation(
        $operationId: ID!
        $branchId: ID!
        $userId: ID!
        $cancellationReason: String!
        $deviceId: String
    ) {
        cancelOperation(
            operationId: $operationId
            branchId: $branchId
            userId: $userId
            cancellationReason: $cancellationReason
            deviceId: $deviceId
        ) {
            success
            message
            operation {
                id
                order
                status
                cancelledAt
            }
            table {
                id
                name
                status
                currentOperationId
                occupiedById
                userName
            }
            stockMovementsCount
        }
    }
`;

// Mutación para imprimir precuenta (mismo nombre que Android: printAccount; no pedimos operation.status por enum REGISTER)
export const PRINT_PRECUENTA = gql`
    mutation PrintPrecuenta(
        $operationId: ID!
        $tableId: ID!
        $branchId: ID!
        $deviceId: String!
        $printerId: ID
    ) {
        printAccount(
            operationId: $operationId
            tableId: $tableId
            branchId: $branchId
            deviceId: $deviceId
            printerId: $printerId
        ) {
            success
            message
            printLocally
            documentData
            operation {
                id
                total
            }
            table {
                id
                name
                status
            }
        }
    }
`;

// Mutación para imprimir precuenta parcial (solo items seleccionados; id + cantidad por línea)
export const PRINT_PARTIAL_PRECUENTA = gql`
    mutation PrintPartialPrecuenta(
        $operationId: ID!
        $detailItems: [PartialDetailInput!]!
        $tableId: ID!
        $branchId: ID!
        $userId: ID!
        $deviceId: String!
        $printerId: ID
    ) {
        printPartialPrecuenta(
            operationId: $operationId
            detailItems: $detailItems
            tableId: $tableId
            branchId: $branchId
            userId: $userId
            deviceId: $deviceId
            printerId: $printerId
        ) {
            success
            message
            printLocally
            documentData
            operation {
                id
                order
            }
            table {
                id
                name
                status
                currentOperationId
                occupiedById
                userName
            }
        }
    }
`;

// Mutación para crear usuario/empleado
export const CREATE_USER = gql`
    mutation CreateUser(
        $dni: String
        $email: String
        $password: String
        $firstName: String!
        $lastName: String!
        $branchId: ID!
        $role: String!
        $phone: String
        $photoBase64: String
    ) {
        createUser(
            dni: $dni
            email: $email
            password: $password
            firstName: $firstName
            lastName: $lastName
            branchId: $branchId
            role: $role
            phone: $phone
            photoBase64: $photoBase64
        ) {
            success
            message
            user {
                id
                dni
                email
                firstName
                lastName
                fullName
                role
                phone
                isActive
            }
        }
    }
`;

/** Multisucursal: alinea user.branch en el servidor con la sede seleccionada (ADMIN). */
export const SWITCH_ACTIVE_BRANCH = gql`
    mutation SwitchActiveBranch($branchId: ID!) {
        switchActiveBranch(branchId: $branchId) {
            success
            message
            branch {
                id
                name
            }
            user {
                id
                branch {
                    id
                    name
                }
            }
        }
    }
`;

/** Soporte: habilita escritura temporal con motivo y ticket. */
export const ELEVATE_SUPPORT_PERMISSIONS = gql`
    mutation ElevateSupportPermissions(
        $reason: String!
        $ticket: String
        $minutes: Int
    ) {
        elevateSupportPermissions(
            reason: $reason
            ticket: $ticket
            minutes: $minutes
        ) {
            success
            message
            expiresAt
            ticket
        }
    }
`;

/** Soporte: finaliza la escritura temporal. */
export const END_SUPPORT_ELEVATION = gql`
    mutation EndSupportElevation {
        endSupportElevation {
            success
            message
        }
    }
`;

/** Soporte: genera el secreto TOTP para enrolar MFA. */
export const START_SUPPORT_TOTP_SETUP = gql`
    mutation StartSupportTotpSetup {
        startSupportTotpSetup {
            success
            message
            secret
            provisioningUri
        }
    }
`;

/** Soporte: activa MFA con un código válido. */
export const CONFIRM_SUPPORT_TOTP = gql`
    mutation ConfirmSupportTotp($code: String!) {
        confirmSupportTotp(code: $code) {
            success
            message
        }
    }
`;

/** Soporte: desactiva MFA con un código válido. */
export const DISABLE_SUPPORT_TOTP = gql`
    mutation DisableSupportTotp($code: String!) {
        disableSupportTotp(code: $code) {
            success
            message
        }
    }
`;

/** Asistente financiero IA (solo ADMIN, solo lectura). */
export const ASK_ASSISTANT = gql`
    mutation AskAssistant(
        $question: String!
        $scope: String
        $start: String
        $end: String
    ) {
        askAssistant(
            question: $question
            scope: $scope
            start: $start
            end: $end
        ) {
            success
            message
            answer
            toolsUsed
            inputTokens
            outputTokens
            provider
            model
        }
    }
`;

// Mutación para actualizar usuario
export const UPDATE_USER = gql`
    mutation UpdateUser(
        $id: ID!
        $email: String
        $password: String
        $firstName: String
        $lastName: String
        $branchId: ID
        $role: String
        $phone: String
        $isActive: Boolean
        $photoBase64: String
    ) {
        updateUser(
            id: $id
            email: $email
            password: $password
            firstName: $firstName
            lastName: $lastName
            branchId: $branchId
            role: $role
            phone: $phone
            isActive: $isActive
            photoBase64: $photoBase64
        ) {
            success
            message
            user {
                id
                dni
                email
                firstName
                lastName
                fullName
                role
                phone
                isActive
            }
        }
    }
`;

// Solo ADMIN: asignar permisos personalizados a un usuario
export const SET_USER_PERMISSIONS = gql`
    mutation SetUserPermissions($userId: ID!, $permissionCodes: [String]!) {
        setUserPermissions(userId: $userId, permissionCodes: $permissionCodes) {
            success
            message
            user {
                id
                customPermissions
            }
        }
    }
`;

// Cargos de la hoja de cierre de caja
export const CREATE_CLOSURE_STAFF_POSITION = gql`
    mutation CreateClosureStaffPosition(
        $branchId: ID!
        $name: String!
        $sortOrder: Int
        $isActive: Boolean
    ) {
        createClosureStaffPosition(
            branchId: $branchId
            name: $name
            sortOrder: $sortOrder
            isActive: $isActive
        ) {
            success
            message
            position {
                id
                name
                sortOrder
                isActive
            }
        }
    }
`;

export const UPDATE_CLOSURE_STAFF_POSITION = gql`
    mutation UpdateClosureStaffPosition(
        $positionId: ID!
        $name: String
        $sortOrder: Int
        $isActive: Boolean
    ) {
        updateClosureStaffPosition(
            positionId: $positionId
            name: $name
            sortOrder: $sortOrder
            isActive: $isActive
        ) {
            success
            message
            position {
                id
                name
                sortOrder
                isActive
            }
        }
    }
`;

export const DELETE_CLOSURE_STAFF_POSITION = gql`
    mutation DeleteClosureStaffPosition($positionId: ID!) {
        deleteClosureStaffPosition(positionId: $positionId) {
            success
            message
        }
    }
`;

// Mutación para cerrar caja
export const CLOSE_CASH = gql`
    mutation CloseCash(
        $userId: ID!
        $branchId: ID!
        $deviceId: ID!
        $cashRegisterId: ID!
        $sheet: CashClosureSheetInput
    ) {
        closeCash(
            userId: $userId
            branchId: $branchId
            deviceId: $deviceId
            cashRegisterId: $cashRegisterId
            sheet: $sheet
        ) {
            success
            message
            printLocally
            documentData
            closure {
                id
                closureNumber
                closedAt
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
                sheet {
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
            sheet {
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
            }
            summary
        }
    }
`;

export const CREATE_CASH_OPENING = gql`
    mutation CreateCashOpening(
        $cashRegisterId: ID!
        $userId: ID!
        $branchId: ID!
        $openingAmount: Float
        $notes: String
    ) {
        createCashOpening(
            cashRegisterId: $cashRegisterId
            userId: $userId
            branchId: $branchId
            openingAmount: $openingAmount
            notes: $notes
        ) {
            success
            message
            opening {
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

// Mutación para crear producto
export const CREATE_PRODUCT = gql`
    mutation CreateProduct(
        $branchId: ID!
        $code: String!
        $name: String!
        $productType: String!
        $salePrice: Float
        $purchasePrice: Float
        $unitMeasure: String
        $preparationTime: Int
        $currentStock: Float
        $stockMin: Float
        $stockMax: Float
        $description: String
        $subcategoryId: ID
        $imageBase64: String
        $managesStock: Boolean
    ) {
        createProduct(
            branchId: $branchId
            code: $code
            name: $name
            productType: $productType
            salePrice: $salePrice
            purchasePrice: $purchasePrice
            unitMeasure: $unitMeasure
            preparationTime: $preparationTime
            currentStock: $currentStock
            stockMin: $stockMin
            stockMax: $stockMax
            description: $description
            subcategoryId: $subcategoryId
            imageBase64: $imageBase64
            managesStock: $managesStock
        ) {
            success
            message
            product {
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
                imageBase64
                isActive
                subcategoryId
            }
        }
    }
`;

// Mutación para actualizar producto
export const UPDATE_PRODUCT = gql`
    mutation UpdateProduct(
        $productId: ID!
        $code: String
        $name: String
        $description: String
        $subcategoryId: ID
        $productType: String
        $salePrice: Float
        $purchasePrice: Float
        $unitMeasure: String
        $preparationTime: Int
        $stockMin: Float
        $stockMax: Float
        $currentStock: Float
        $isActive: Boolean
        $managesStock: Boolean
        $imageBase64: String
    ) {
        updateProduct(
            productId: $productId
            code: $code
            name: $name
            description: $description
            subcategoryId: $subcategoryId
            productType: $productType
            salePrice: $salePrice
            purchasePrice: $purchasePrice
            unitMeasure: $unitMeasure
            preparationTime: $preparationTime
            stockMin: $stockMin
            stockMax: $stockMax
            currentStock: $currentStock
            isActive: $isActive
            managesStock: $managesStock
            imageBase64: $imageBase64
        ) {
            success
            message
            product {
                id
                code
                name
                description
                salePrice
                preparationTime
                currentStock
                isActive
                imageBase64
            }
        }
    }
`;

// Mutación para agregar ingrediente a una receta
export const ADD_RECIPE = gql`
    mutation AddRecipe(
        $productId: ID!
        $ingredientId: ID!
        $quantity: Float!
        $unitMeasure: String!
        $notes: String
        $userId: ID!
    ) {
        addRecipe(
            productId: $productId
            ingredientId: $ingredientId
            quantity: $quantity
            unitMeasure: $unitMeasure
            notes: $notes
            userId: $userId
        ) {
            success
            message
            recipe {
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
    }
`;

// Mutación para eliminar ingrediente de una receta
export const REMOVE_RECIPE = gql`
    mutation RemoveRecipe($recipeId: ID!, $userId: ID!) {
        removeRecipe(recipeId: $recipeId, userId: $userId) {
            success
            message
        }
    }
`;

// Mutación para crear operación de compra
export const CREATE_PURCHASE_OPERATION = gql`
    mutation CreatePurchaseOperation(
        $branchId: ID!
        $personId: ID
        $userId: ID!
        $operationDate: String
        $notes: String
        $details: [OperationDetailInput!]!
        $payments: [PaymentInput!]!
        $subtotal: Float
        $igvAmount: Float
        $igvPercentage: Float
        $total: Float
    ) {
        createPurchaseOperation(
            branchId: $branchId
            personId: $personId
            userId: $userId
            operationDate: $operationDate
            notes: $notes
            details: $details
            payments: $payments
            subtotal: $subtotal
            igvAmount: $igvAmount
            igvPercentage: $igvPercentage
            total: $total
        ) {
            success
            message
            operation {
                id
                order
                operationDate
                status
                subtotal
                igvAmount
                igvPercentage
                total
                notes
                person {
                    id
                    name
                }
                user {
                    id
                    fullName
                }
            }
            stockMovementsCount
        }
    }
`;

// Mutación para cancelar operación de compra
export const CANCEL_PURCHASE_OPERATION = gql`
    mutation CancelPurchaseOperation(
        $operationId: ID!
        $branchId: ID!
        $userId: ID!
        $cancellationReason: String!
    ) {
        cancelPurchaseOperation(
            operationId: $operationId
            branchId: $branchId
            userId: $userId
            cancellationReason: $cancellationReason
        ) {
            success
            message
            operation {
                id
                order
                status
                cancelledAt
            }
            stockMovementsCount
        }
    }
`;

// Mutación para crear persona (cliente o proveedor)
export const CREATE_PERSON = gql`
    mutation CreatePerson(
        $branchId: ID!
        $documentType: String!
        $documentNumber: String!
        $name: String!
        $address: String
        $phone: String
        $email: String
        $isCustomer: Boolean
        $isSupplier: Boolean
    ) {
        createPerson(
            branchId: $branchId
            documentType: $documentType
            documentNumber: $documentNumber
            name: $name
            address: $address
            phone: $phone
            email: $email
            isCustomer: $isCustomer
            isSupplier: $isSupplier
        ) {
            success
            message
            person {
                id
                name
                documentType
                documentNumber
                email
                phone
                address
                isCustomer
                isSupplier
                isActive
            }
        }
    }
`;

// Mutación para crear categoría
export const CREATE_CATEGORY = gql`
    mutation CreateCategory(
        $branchId: ID!
        $name: String!
        $description: String
        $icon: String
        $color: String
        $order: Int
        $isActive: Boolean
    ) {
        createCategory(
            branchId: $branchId
            name: $name
            description: $description
            icon: $icon
            color: $color
            order: $order
            isActive: $isActive
        ) {
            success
            message
            category {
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

// Mutación para crear subcategoría
export const CREATE_SUBCATEGORY = gql`
    mutation CreateSubcategory(
        $categoryId: ID!
        $name: String!
        $description: String
        $icon: String
        $color: String
        $order: Int
        $isActive: Boolean
    ) {
        createSubcategory(
            categoryId: $categoryId
            name: $name
            description: $description
            icon: $icon
            color: $color
            order: $order
            isActive: $isActive
        ) {
            success
            message
            subcategory {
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
    }
`;

// Mutación para crear modificador (observación)
export const CREATE_MODIFIER = gql`
    mutation CreateModifier(
        $subcategoryId: ID!
        $note: String!
        $isActive: Boolean
    ) {
        createModifier(
            subcategoryId: $subcategoryId
            note: $note
            isActive: $isActive
        ) {
            success
            message
            modifier {
                id
                note
                isActive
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
    }
`;

// Mutación para actualizar categoría
export const UPDATE_CATEGORY = gql`
    mutation UpdateCategory(
        $categoryId: ID!
        $name: String
        $description: String
        $icon: String
        $color: String
        $order: Int
        $isActive: Boolean
    ) {
        updateCategory(
            categoryId: $categoryId
            name: $name
            description: $description
            icon: $icon
            color: $color
            order: $order
            isActive: $isActive
        ) {
            success
            message
            category {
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

// Mutación para actualizar subcategoría
export const UPDATE_SUBCATEGORY = gql`
    mutation UpdateSubcategory(
        $subcategoryId: ID!
        $categoryId: ID
        $name: String
        $description: String
        $icon: String
        $color: String
        $order: Int
        $isActive: Boolean
    ) {
        updateSubcategory(
            subcategoryId: $subcategoryId
            categoryId: $categoryId
            name: $name
            description: $description
            icon: $icon
            color: $color
            order: $order
            isActive: $isActive
        ) {
            success
            message
            subcategory {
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
    }
`;

// Mutación para actualizar modificador (observación)
export const UPDATE_MODIFIER = gql`
    mutation UpdateModifier(
        $modifierId: ID!
        $note: String
        $isActive: Boolean
    ) {
        updateModifier(
            modifierId: $modifierId
            note: $note
            isActive: $isActive
        ) {
            success
            message
            modifier {
                id
                note
                isActive
                subcategory {
                    id
                    name
                }
            }
        }
    }
`;

// Mutación para eliminar modificador (observación)
export const DELETE_MODIFIER = gql`
    mutation DeleteModifier($modifierId: ID!) {
        deleteModifier(modifierId: $modifierId) {
            success
            message
        }
    }
`;

// Mutación para cancelar documento emitido (boleta/factura)
export const CANCEL_ISSUED_DOCUMENT = gql`
    mutation CancelIssuedDocument(
        $issuedDocumentId: ID!
        $userId: ID!
        $cancellationReason: String!
        $cancellationDescription: String
    ) {
        cancelIssuedDocument(
            issuedDocumentId: $issuedDocumentId
            userId: $userId
            cancellationReason: $cancellationReason
            cancellationDescription: $cancellationDescription
        ) {
            success
            message
            issuedDocument {
                id
                serial
                number
                billingStatus
                cancellationReason
                cancellationDescription
                cancellationDate
            }
        }
    }
`;

/** Convierte un documento activo a otro tipo o al mismo tipo (re-emisión con otro cliente). */
export const CONVERT_DOCUMENT = gql`
    mutation ConvertDocument(
        $issuedDocumentId: ID!
        $newDocumentId: ID!
        $serial: String!
        $personId: ID
        $userId: ID!
        $emissionDate: Date!
        $emissionTime: Time!
    ) {
        convertDocument(
            issuedDocumentId: $issuedDocumentId
            newDocumentId: $newDocumentId
            serial: $serial
            personId: $personId
            userId: $userId
            emissionDate: $emissionDate
            emissionTime: $emissionTime
        ) {
            success
            message
            issuedDocument {
                id
                serial
                number
                billingStatus
                totalAmount
            }
        }
    }
`;

/** Reactiva mesa: anula comprobante y pagos, operación a PROCESSING, mesa OCCUPIED. Solo RESTAURANT. */
export const REACTIVATE_TABLE = gql`
    mutation ReactivateTable($issuedDocumentId: ID!, $userId: ID!) {
        reactivateTable(issuedDocumentId: $issuedDocumentId, userId: $userId) {
            success
            message
            operation {
                id
                status
                order
            }
            table {
                id
                name
                status
            }
        }
    }
`;

/** Anulación completa: cancela documento, pagos, operación, ítems y restaura stock. */
export const FULL_ANNULMENT = gql`
    mutation FullAnnulment(
        $issuedDocumentId: ID!
        $userId: ID!
        $cancellationReason: String!
        $cancellationDescription: String
    ) {
        fullAnnulment(
            issuedDocumentId: $issuedDocumentId
            userId: $userId
            cancellationReason: $cancellationReason
            cancellationDescription: $cancellationDescription
        ) {
            success
            message
        }
    }
`;

/** Tras anular comprobante fiscal: revierte pagos en caja (sin cierre), orden a PROCESSING, mesa si aplica. Requiere permiso cash.void en backend. */
export const REOPEN_ORDER_FROM_ANNULLED_DOCUMENT = gql`
    mutation ReopenOrderFromAnnulledDocument(
        $issuedDocumentId: ID!
        $userId: ID!
    ) {
        reopenOrderFromAnnulledDocument(
            issuedDocumentId: $issuedDocumentId
            userId: $userId
        ) {
            success
            message
            operation {
                id
                order
                status
                operationType
            }
            table {
                id
                name
                status
                currentOperationId
            }
        }
    }
`;

// Mutación para reimprimir documento (camelCase - por si el schema usa camelCase)
export const REPRINT_DOCUMENT = gql`
    mutation ReprintDocument(
        $operationId: ID
        $issuedDocumentId: ID
        $documentType: String!
        $deviceId: String!
    ) {
        reprintDocument(
            operationId: $operationId
            issuedDocumentId: $issuedDocumentId
            documentType: $documentType
            deviceId: $deviceId
        ) {
            success
            message
            printLocally
            documentData
        }
    }
`;

// Mutación para crear transacción manual (Ingreso/Egreso)
export const CREATE_MANUAL_TRANSACTION = gql`
    mutation CreateManualTransaction(
        $cashRegisterId: ID!
        $transactionType: String!
        $payments: [PaymentInput!]!
        $notes: String
        $userId: ID!
        $branchId: ID!
    ) {
        createManualTransaction(
            cashRegisterId: $cashRegisterId
            transactionType: $transactionType
            payments: $payments
            notes: $notes
            userId: $userId
            branchId: $branchId
        ) {
            success
            message
            payments {
                id
                paymentType
                paymentMethod
                totalAmount
                paidAmount
                transactionType
                status
                paymentDate
                notes
                dueDate
                referenceNumber
                cashRegister {
                    id
                }
            }
        }
    }
`;

// Mutación para crear Factura o Boleta desde documento anulado
export const CREATE_ISSUED_DOCUMENT_FROM_ANNULLED = gql`
    mutation CreateIssuedDocumentFromAnnulled(
        $parentIssuedDocumentId: ID!
        $branchId: ID!
        $documentId: ID!
        $serial: String!
        $personId: ID
        $userId: ID!
        $emissionDate: Date!
        $emissionTime: Time!
        $currency: String!
        $exchangeRate: Float!
        $itemsTotalDiscount: Float!
        $globalDiscount: Float!
        $globalDiscountPercent: Float!
        $totalDiscount: Float!
        $igvPercent: Float!
        $igvAmount: Float!
        $totalTaxable: Float!
        $totalUnaffected: Float!
        $totalExempt: Float!
        $totalFree: Float!
        $totalAmount: Float!
        $items: [IssuedDocumentItemInput!]!
        $notes: String
        $deviceId: String
        $printerId: ID
    ) {
        createIssuedDocumentFromAnnulled(
            parentIssuedDocumentId: $parentIssuedDocumentId
            branchId: $branchId
            documentId: $documentId
            serial: $serial
            personId: $personId
            userId: $userId
            emissionDate: $emissionDate
            emissionTime: $emissionTime
            currency: $currency
            exchangeRate: $exchangeRate
            itemsTotalDiscount: $itemsTotalDiscount
            globalDiscount: $globalDiscount
            globalDiscountPercent: $globalDiscountPercent
            totalDiscount: $totalDiscount
            igvPercent: $igvPercent
            igvAmount: $igvAmount
            totalTaxable: $totalTaxable
            totalUnaffected: $totalUnaffected
            totalExempt: $totalExempt
            totalFree: $totalFree
            totalAmount: $totalAmount
            items: $items
            notes: $notes
            deviceId: $deviceId
            printerId: $printerId
        ) {
            success
            message
            issuedDocument {
                id
                serial
                number
                billingStatus
            }
        }
    }
`;

// Mutación para reimprimir cierre de caja (anteriores o el recién cerrado)
export const REPRINT_CLOSURE = gql`
    mutation ReprintClosure($closureId: ID!, $deviceId: String!) {
        reprintClosure(closureId: $closureId, deviceId: $deviceId) {
            success
            message
            printLocally
            documentData
        }
    }
`;

// Imprime egresos de un cierre en impresora de red (Raspberry), deviceId = MAC de la PC
export const PRINT_CLOSURE_EXPENSES = gql`
    mutation PrintClosureExpenses($closureId: ID!, $deviceId: String!) {
        printClosureExpenses(closureId: $closureId, deviceId: $deviceId) {
            success
            message
            printLocally
            documentData
        }
    }
`;

// Mutación para imprimir un listado único de egresos por rango de fechas
// (sin depender de un cierre de caja puntual, a diferencia de PRINT_CLOSURE_EXPENSES)
export const PRINT_EXPENSES_REPORT = gql`
    mutation PrintExpensesReport(
        $branchId: ID!
        $startDate: DateTime!
        $endDate: DateTime!
        $deviceId: String!
        $userId: ID!
        $paymentMethod: String
    ) {
        printExpensesReport(
            branchId: $branchId
            startDate: $startDate
            endDate: $endDate
            deviceId: $deviceId
            userId: $userId
            paymentMethod: $paymentMethod
        ) {
            success
            message
            printLocally
            documentData
        }
    }
`;

// Abre la gaveta de la impresora de caja (USB/integrada o red / Raspberry)
export const OPEN_CASH_DRAWER = gql`
    mutation OpenCashDrawer($deviceId: String!, $branchId: ID!) {
        openCashDrawer(deviceId: $deviceId, branchId: $branchId) {
            success
            message
            printLocally
            printViaBluetooth
            documentData
        }
    }
`;

// Mutación para imprimir movimiento de caja (ingreso/egreso)
export const PRINT_PAYMENT = gql`
    mutation PrintPayment($paymentId: ID!, $deviceId: String!) {
        printPayment(paymentId: $paymentId, deviceId: $deviceId) {
            success
            message
            printLocally
            documentData
        }
    }
`;

// Anula solo ingresos/egresos manuales (sin operación asociada). No compras ni ventas.
export const CANCEL_PAYMENT = gql`
    mutation CancelPayment($paymentId: ID!) {
        cancelPayment(paymentId: $paymentId) {
            success
            message
        }
    }
`;

/** Cambia método de pago o cobra crédito pendiente (crea movimiento nuevo en backend). Requiere cash.change_payment_method. */
export const UPDATE_PAYMENT_METHOD = gql`
    mutation UpdatePaymentMethod($paymentId: ID!, $newPaymentMethod: String!) {
        updatePaymentMethod(
            paymentId: $paymentId
            newPaymentMethod: $newPaymentMethod
        ) {
            success
            message
            payment {
                id
                paymentMethod
            }
        }
    }
`;

// Mutación para crear venta para llevar (carry out)
export const CREATE_SALE_CARRY_OUT = gql`
    mutation CreateSaleCarryOut(
        $branchId: ID!
        $userId: ID!
        $personId: ID
        $documentId: ID!
        $serial: String!
        $emissionDate: Date!
        $emissionTime: Time!
        $currency: String!
        $exchangeRate: Float!
        $itemsTotalDiscount: Float!
        $globalDiscount: Float!
        $globalDiscountPercent: Float!
        $totalDiscount: Float!
        $globalDiscountOnTotal: Float
        $igvPercent: Float!
        $igvAmount: Float!
        $totalTaxable: Float!
        $totalUnaffected: Float!
        $totalExempt: Float!
        $totalFree: Float!
        $totalAmount: Float!
        $items: [CarryOutItemInput!]!
        $payments: [PaymentInput!]!
        $notes: String
        $deviceId: String
        $printerId: ID
        $shouldPrint: Boolean
        $driverId: ID
    ) {
        createSaleCarryOut(
            branchId: $branchId
            userId: $userId
            personId: $personId
            documentId: $documentId
            serial: $serial
            emissionDate: $emissionDate
            emissionTime: $emissionTime
            currency: $currency
            exchangeRate: $exchangeRate
            itemsTotalDiscount: $itemsTotalDiscount
            globalDiscount: $globalDiscount
            globalDiscountPercent: $globalDiscountPercent
            totalDiscount: $totalDiscount
            globalDiscountOnTotal: $globalDiscountOnTotal
            igvPercent: $igvPercent
            igvAmount: $igvAmount
            totalTaxable: $totalTaxable
            totalUnaffected: $totalUnaffected
            totalExempt: $totalExempt
            totalFree: $totalFree
            totalAmount: $totalAmount
            items: $items
            payments: $payments
            notes: $notes
            deviceId: $deviceId
            printerId: $printerId
            shouldPrint: $shouldPrint
            driverId: $driverId
        ) {
            success
            message
            issuedDocument {
                id
                serial
                number
                billingStatus
            }
            operation {
                id
                order
                status
            }
            printLocally
            printViaBluetooth
            documentData
        }
    }
`;

/** Producto de sistema para vender algo fuera de carta (el nombre y el precio van en cada línea). */
export const GET_OR_CREATE_MISC_PRODUCT = gql`
    mutation GetOrCreateMiscProduct($branchId: ID!) {
        getOrCreateMiscProduct(branchId: $branchId) {
            success
            message
            product {
                id
            }
        }
    }
`;

/** Obtiene (o crea si no existe) el producto de servicio "Delivery" de la sede, para agregarlo al carrito con el costo de envío. */
export const GET_OR_CREATE_DELIVERY_PRODUCT = gql`
    mutation GetOrCreateDeliveryProduct($branchId: ID!) {
        getOrCreateDeliveryProduct(branchId: $branchId) {
            success
            message
            product {
                id
                code
                name
                salePrice
                productType
                unitMeasure
            }
        }
    }
`;

// ——— Configuración de impresoras (backend Graphene: createPrinter, updatePrinter, etc.) ———
export const CREATE_PRINTER = gql`
    mutation CreatePrinter(
        $raspberryPiId: ID!
        $name: String!
        $code: String!
        $ipAddress: String!
        $port: Int
        $printerType: String
        $paperWidth: Int
        $charactersPerLine: Int
        $encoding: String
        $isKitchen: Boolean
        $isBar: Boolean
        $isCashier: Boolean
        $isReceipt: Boolean
        $isInvoice: Boolean
    ) {
        createPrinter(
            raspberryPiId: $raspberryPiId
            name: $name
            code: $code
            ipAddress: $ipAddress
            port: $port
            printerType: $printerType
            paperWidth: $paperWidth
            charactersPerLine: $charactersPerLine
            encoding: $encoding
            isKitchen: $isKitchen
            isBar: $isBar
            isCashier: $isCashier
            isReceipt: $isReceipt
            isInvoice: $isInvoice
        ) {
            printer {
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
            }
            success
            message
        }
    }
`;

export const UPDATE_PRINTER = gql`
    mutation UpdatePrinter(
        $printerId: ID!
        $name: String
        $code: String
        $ipAddress: String
        $port: Int
        $printerType: String
        $paperWidth: Int
        $charactersPerLine: Int
        $encoding: String
        $isKitchen: Boolean
        $isBar: Boolean
        $isCashier: Boolean
        $isReceipt: Boolean
        $isInvoice: Boolean
        $isActive: Boolean
    ) {
        updatePrinter(
            printerId: $printerId
            name: $name
            code: $code
            ipAddress: $ipAddress
            port: $port
            printerType: $printerType
            paperWidth: $paperWidth
            charactersPerLine: $charactersPerLine
            encoding: $encoding
            isKitchen: $isKitchen
            isBar: $isBar
            isCashier: $isCashier
            isReceipt: $isReceipt
            isInvoice: $isInvoice
            isActive: $isActive
        ) {
            printer {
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
            }
            success
            message
        }
    }
`;

export const ASSIGN_CATEGORY_TO_PRINTER = gql`
    mutation AssignCategoryToPrinter(
        $printerId: ID!
        $categoryId: ID!
        $priority: Int
    ) {
        assignCategoryToPrinter(
            printerId: $printerId
            categoryId: $categoryId
            priority: $priority
        ) {
            categoryPrinter {
                id
                priority
                category {
                    id
                    name
                }
                printer {
                    id
                    name
                }
            }
            success
            message
        }
    }
`;

export const BULK_ASSIGN_CATEGORY_PRINTERS = gql`
    mutation BulkAssignCategoryPrinters(
        $categoryIds: [ID]!
        $printerIds: [ID]!
        $priority: Int
    ) {
        bulkAssignCategoryPrinters(
            categoryIds: $categoryIds
            printerIds: $printerIds
            priority: $priority
        ) {
            success
            message
            createdCount
        }
    }
`;

export const REMOVE_CATEGORY_PRINTERS = gql`
    mutation RemoveCategoryPrinters($ids: [ID]!) {
        removeCategoryPrinters(ids: $ids) {
            success
            message
            removedCount
        }
    }
`;

// ——— Configuración de impresión por dispositivo (DevicePrintConfig) ———
export const CREATE_DEVICE_PRINT_CONFIG = gql`
    mutation CreateDevicePrintConfig(
        $branchId: ID!
        $deviceId: String!
        $deviceName: String!
        $printType: String!
        $categoryId: ID
        $printerId: ID
        $copies: Int
        $priority: Int
        $useIntegratedPrinter: Boolean
        $useBluetoothPrinter: Boolean
        $isActive: Boolean
    ) {
        createDevicePrintConfig(
            branchId: $branchId
            deviceId: $deviceId
            deviceName: $deviceName
            printType: $printType
            categoryId: $categoryId
            printerId: $printerId
            copies: $copies
            priority: $priority
            useIntegratedPrinter: $useIntegratedPrinter
            useBluetoothPrinter: $useBluetoothPrinter
            isActive: $isActive
        ) {
            devicePrintConfig {
                id
                deviceId
                deviceName
                printType
            }
            success
            message
        }
    }
`;

export const UPDATE_DEVICE_PRINT_CONFIG = gql`
    mutation UpdateDevicePrintConfig(
        $configId: ID!
        $deviceName: String
        $printType: String
        $categoryId: ID
        $printerId: ID
        $copies: Int
        $priority: Int
        $useIntegratedPrinter: Boolean
        $useBluetoothPrinter: Boolean
        $isActive: Boolean
    ) {
        updateDevicePrintConfig(
            configId: $configId
            deviceName: $deviceName
            printType: $printType
            categoryId: $categoryId
            printerId: $printerId
            copies: $copies
            priority: $priority
            useIntegratedPrinter: $useIntegratedPrinter
            useBluetoothPrinter: $useBluetoothPrinter
            isActive: $isActive
        ) {
            devicePrintConfig {
                id
                deviceId
                deviceName
                printType
            }
            success
            message
        }
    }
`;

export const DELETE_DEVICE_PRINT_CONFIGS = gql`
    mutation DeleteDevicePrintConfigs($ids: [ID]!) {
        deleteDevicePrintConfigs(ids: $ids) {
            success
            message
            deletedCount
        }
    }
`;

// ── CREAR PROMOCIÓN ──
export const CREATE_PROMOTION = gql`
    mutation CreatePromotion(
        $branchId: ID!
        $name: String!
        $description: String
        $promotionType: String!
        $validFrom: String!
        $validTo: String
        $daysOfWeek: String
        $timeFrom: String
        $timeTo: String
        $discountPercent: Float
        $discountAmount: Float
        $buyQuantity: Int
        $getQuantity: Int
        $giftProductId: ID
        $giftQuantity: Float
        $minPurchaseAmount: Float
        $appliesTo: String
        $priority: Int
        $isActive: Boolean
        $photoBase64: String
    ) {
        createPromotion(
            branchId: $branchId
            name: $name
            description: $description
            promotionType: $promotionType
            validFrom: $validFrom
            validTo: $validTo
            daysOfWeek: $daysOfWeek
            timeFrom: $timeFrom
            timeTo: $timeTo
            discountPercent: $discountPercent
            discountAmount: $discountAmount
            buyQuantity: $buyQuantity
            getQuantity: $getQuantity
            giftProductId: $giftProductId
            giftQuantity: $giftQuantity
            minPurchaseAmount: $minPurchaseAmount
            appliesTo: $appliesTo
            priority: $priority
            isActive: $isActive
            photoBase64: $photoBase64
        ) {
            success
            message
            promotion {
                id
                name
                promotionType
                isActive
                photoUrl
            }
        }
    }
`;

// ── CREAR COMBO (promoción + producto vendible + scopes, en una sola llamada) ──
export const CREATE_COMBO = gql`
    mutation CreateCombo(
        $branchId: ID!
        $name: String!
        $description: String
        $salePrice: Float!
        $validFrom: String!
        $validTo: String
        $daysOfWeek: String
        $timeFrom: String
        $timeTo: String
        $priority: Int
        $isActive: Boolean
        $photoBase64: String
        $scopes: [ScopeInput!]!
    ) {
        createCombo(
            branchId: $branchId
            name: $name
            description: $description
            salePrice: $salePrice
            validFrom: $validFrom
            validTo: $validTo
            daysOfWeek: $daysOfWeek
            timeFrom: $timeFrom
            timeTo: $timeTo
            priority: $priority
            isActive: $isActive
            photoBase64: $photoBase64
            scopes: $scopes
        ) {
            success
            message
            promotion {
                id
                name
                promotionType
                isActive
                photoUrl
            }
            product {
                id
                code
                name
                salePrice
            }
        }
    }
`;

// ── EDITAR PROMOCIÓN ──
export const UPDATE_PROMOTION = gql`
    mutation UpdatePromotion(
        $promotionId: ID!
        $name: String
        $description: String
        $promotionType: String
        $validFrom: String
        $validTo: String
        $daysOfWeek: String
        $timeFrom: String
        $timeTo: String
        $discountPercent: Float
        $discountAmount: Float
        $buyQuantity: Int
        $getQuantity: Int
        $giftProductId: ID
        $giftQuantity: Float
        $minPurchaseAmount: Float
        $appliesTo: String
        $priority: Int
        $isActive: Boolean
        $photoBase64: String
    ) {
        updatePromotion(
            promotionId: $promotionId
            name: $name
            description: $description
            promotionType: $promotionType
            validFrom: $validFrom
            validTo: $validTo
            daysOfWeek: $daysOfWeek
            timeFrom: $timeFrom
            timeTo: $timeTo
            discountPercent: $discountPercent
            discountAmount: $discountAmount
            buyQuantity: $buyQuantity
            getQuantity: $getQuantity
            giftProductId: $giftProductId
            giftQuantity: $giftQuantity
            minPurchaseAmount: $minPurchaseAmount
            appliesTo: $appliesTo
            priority: $priority
            isActive: $isActive
            photoBase64: $photoBase64
        ) {
            success
            message
            promotion {
                id
                name
                promotionType
                isActive
                photoUrl
            }
        }
    }
`;

// ── VINCULAR PRODUCTO PROMOTION CON PROMOCIÓN COMBO ──
export const LINK_PRODUCT_TO_PROMOTION = gql`
    mutation LinkProductToPromotion($productId: ID!, $promotionId: ID) {
        linkProductToPromotion(
            productId: $productId
            promotionId: $promotionId
        ) {
            success
            message
        }
    }
`;

// ── ACTUALIZAR SCOPES DE PROMOCIÓN ──
export const SET_PROMOTION_SCOPES = gql`
    mutation SetPromotionScopes($promotionId: ID!, $scopes: [ScopeInput!]!) {
        setPromotionScopes(promotionId: $promotionId, scopes: $scopes) {
            success
            message
            promotion {
                id
                scopes {
                    id
                    label
                    scopeLabel
                    requiredQuantity
                    discountAmount
                }
            }
        }
    }
`;

// -- COCINA: Mutaciones --
export const MARK_ITEM_PREPARED = gql`
    mutation MarkItemPrepared(
        $detailId: ID!
        $userId: ID!
    ) {
        markItemPrepared(
            detailId: $detailId
            userId: $userId
        ) {
            success
            message
        }
    }
`;

export const MARK_PARTIAL_PREPARED = gql`
    mutation MarkPartialPrepared(
        $detailId: ID!
        $preparedQuantity: Float!
        $userId: ID!
    ) {
        markPartialPrepared(
            detailId: $detailId
            preparedQuantity: $preparedQuantity
            userId: $userId
        ) {
            success
            message
        }
    }
`;

export const MARK_ORDER_PREPARED = gql`
    mutation MarkOrderPrepared(
        $operationId: ID!
        $userId: ID!
    ) {
        markOrderPrepared(
            operationId: $operationId
            userId: $userId
        ) {
            success
            message
        }
    }
`;

export const MARK_GROUP_PREPARED = gql`
    mutation MarkGroupPrepared(
        $detailIds: [ID!]!
        $userId: ID!
    ) {
        markGroupPrepared(
            detailIds: $detailIds
            userId: $userId
        ) {
            success
            message
        }
    }
`;

export const UPDATE_BRANCH = gql`
    mutation UpdateBranch(
        $id: ID!
        $name: String
        $password: String
        $address: String
        $phone: String
        $latitude: Float
        $longitude: Float
        $igvPercentage: Float
        $taxAffectationType: String
        $pdfSize: String
        $pdfColor: String
        $isPayment: Boolean
        $isBilling: Boolean
        $isDelivery: Boolean
        $isActive: Boolean
        $logoBase64: String
        $isKitchenPrint: Boolean
        $isKitchenDisplay: Boolean
        $printCancellations: Boolean
        $isCommandItemMode: Boolean
        $requireWaiterPassword: Boolean
        $isMultiWaiterEnabled: Boolean
        $separateRepeatedItems: Boolean
        $allowCloseWithOccupiedTables: Boolean
        $allowCashOpenings: Boolean
        $allowCashClosureSheet: Boolean
        $tipsEnabled: Boolean
        $suggestedTipPercent: Float
        $tipAllowSplit: Boolean
        $tipDefaultRecipientMode: String
    ) {
        updateBranch(
            id: $id
            name: $name
            password: $password
            address: $address
            phone: $phone
            latitude: $latitude
            longitude: $longitude
            igvPercentage: $igvPercentage
            taxAffectationType: $taxAffectationType
            pdfSize: $pdfSize
            pdfColor: $pdfColor
            isPayment: $isPayment
            isBilling: $isBilling
            isDelivery: $isDelivery
            isActive: $isActive
            logoBase64: $logoBase64
            isKitchenPrint: $isKitchenPrint
            isKitchenDisplay: $isKitchenDisplay
            printCancellations: $printCancellations
            isCommandItemMode: $isCommandItemMode
            requireWaiterPassword: $requireWaiterPassword
            isMultiWaiterEnabled: $isMultiWaiterEnabled
            separateRepeatedItems: $separateRepeatedItems
            allowCloseWithOccupiedTables: $allowCloseWithOccupiedTables
            allowCashOpenings: $allowCashOpenings
            allowCashClosureSheet: $allowCashClosureSheet
            tipsEnabled: $tipsEnabled
            suggestedTipPercent: $suggestedTipPercent
            tipAllowSplit: $tipAllowSplit
            tipDefaultRecipientMode: $tipDefaultRecipientMode
        ) {
            success
            message
            branch {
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
    }
`;

export const REGISTER_OPERATION_TIPS = gql`
    mutation RegisterOperationTips(
        $operationId: ID!
        $branchId: ID!
        $userId: ID!
        $issuedDocumentId: ID
        $tips: [PaymentInput!]!
    ) {
        registerOperationTips(
            operationId: $operationId
            branchId: $branchId
            userId: $userId
            issuedDocumentId: $issuedDocumentId
            tips: $tips
        ) {
            success
            message
            payments {
                id
                paidAmount
                paymentMethod
                paymentPurpose
                tipWaiter {
                    id
                    fullName
                }
            }
        }
    }
`;

// Importación masiva de stock desde Excel (solo ADMIN). Cada fila trae la cantidad FINAL
// contada; el backend registra una salida del stock anterior + entrada del nuevo conteo.
export const BULK_IMPORT_STOCK = gql`
    mutation BulkImportStock($branchId: ID!, $rows: [StockImportRowInput]!, $reason: String) {
        bulkImportStock(branchId: $branchId, rows: $rows, reason: $reason) {
            success
            message
            updatedCount
            results {
                row
                productCode
                success
                message
                oldQuantity
                newQuantity
                oldSalePrice
                newSalePrice
            }
        }
    }
`;

/** Carga masiva de catálogo (.xlsx), misma lógica que admin Django. Solo ADMIN. */
export const BULK_IMPORT_CATALOG = gql`
    mutation BulkImportCatalog($branchId: ID!, $excelBase64: String!) {
        bulkImportCatalog(branchId: $branchId, excelBase64: $excelBase64) {
            success
            message
            createdCategories
            createdSubcategories
            createdModifiers
            createdProducts
            updatedProducts
            errors
        }
    }
`;

// ==============================================
// ALMACENES (Warehouse) — requiere Company.usesWarehouses + permiso warehouses.manage
// ==============================================
export const CREATE_WAREHOUSE = gql`
    mutation CreateWarehouse($branchId: ID!, $name: String!) {
        createWarehouse(branchId: $branchId, name: $name) {
            success
            message
            warehouse {
                id
                name
                isActive
                isDefaultPurchase
                isDefaultSale
                createdAt
            }
        }
    }
`;

export const UPDATE_WAREHOUSE = gql`
    mutation UpdateWarehouse($warehouseId: ID!, $name: String, $isActive: Boolean) {
        updateWarehouse(warehouseId: $warehouseId, name: $name, isActive: $isActive) {
            success
            message
            warehouse {
                id
                name
                isActive
                isDefaultPurchase
                isDefaultSale
                createdAt
            }
        }
    }
`;

// Marca un almacén como "de entrada" (compras) o "de salida" (ventas) de su sucursal
// (desmarca el que tenía ese rol antes). Un almacén puede tener ambos roles a la vez.
// Esto NO mueve stock, solo cambia de/hacia cuál se descuenta o acredita en adelante.
export const SET_DEFAULT_WAREHOUSE = gql`
    mutation SetDefaultWarehouse($warehouseId: ID!, $role: String!) {
        setDefaultWarehouse(warehouseId: $warehouseId, role: $role) {
            success
            message
            warehouse {
                id
                name
                isActive
                isDefaultPurchase
                isDefaultSale
                createdAt
            }
        }
    }
`;

// Transferencia de stock entre 2 almacenes de la MISMA sucursal.
export const TRANSFER_WAREHOUSE_STOCK = gql`
    mutation TransferWarehouseStock(
        $fromWarehouseId: ID!
        $toWarehouseId: ID!
        $productId: ID!
        $quantity: Float!
        $reason: String
    ) {
        transferWarehouseStock(
            fromWarehouseId: $fromWarehouseId
            toWarehouseId: $toWarehouseId
            productId: $productId
            quantity: $quantity
            reason: $reason
        ) {
            success
            message
            fromStock {
                id
                currentQuantity
            }
            toStock {
                id
                currentQuantity
            }
        }
    }
`;

// ==============================================
// NOTA DE TRANSFERENCIA INTERNA (entre almacenes de la MISMA sucursal) — folio TRI-XXXX
// ==============================================

// Transferencia interna batch: mueve N productos y crea UNA nota con folio TRI-XXXX.
// Los ítems no tienen estado: el stock se mueve al confirmar (no hay recepción).
export const TRANSFER_WAREHOUSE_STOCK_NOTE = gql`
    mutation TransferWarehouseStockNote(
        $fromWarehouseId: ID!
        $toWarehouseId: ID!
        $items: [InternalTransferItemInput!]!
        $motive: String
        $notes: String
    ) {
        transferWarehouseStockNote(
            fromWarehouseId: $fromWarehouseId
            toWarehouseId: $toWarehouseId
            items: $items
            motive: $motive
            notes: $notes
        ) {
            success
            message
            folio
            note {
                ${INTERNAL_TRANSFER_NOTE_FIELDS}
            }
            results {
                productId
                productName
                success
                message
            }
        }
    }
`;

// ==============================================
// INGREDIENTES MAESTROS (MasterIngredient) — requiere Company.usesMasterIngredients
// ==============================================
export const CREATE_MASTER_INGREDIENT = gql`
    mutation CreateMasterIngredient($name: String!, $unitMeasure: String) {
        createMasterIngredient(name: $name, unitMeasure: $unitMeasure) {
            success
            message
            masterIngredient {
                id
                name
                unitMeasure
                isActive
            }
        }
    }
`;

export const UPDATE_MASTER_INGREDIENT = gql`
    mutation UpdateMasterIngredient(
        $masterIngredientId: ID!
        $name: String
        $unitMeasure: String
        $isActive: Boolean
    ) {
        updateMasterIngredient(
            masterIngredientId: $masterIngredientId
            name: $name
            unitMeasure: $unitMeasure
            isActive: $isActive
        ) {
            success
            message
            masterIngredient {
                id
                name
                unitMeasure
                isActive
            }
        }
    }
`;

// masterIngredientId=null desvincula el producto actual.
export const LINK_PRODUCT_TO_MASTER_INGREDIENT = gql`
    mutation LinkProductToMasterIngredient($productId: ID!, $masterIngredientId: ID) {
        linkProductToMasterIngredient(
            productId: $productId
            masterIngredientId: $masterIngredientId
        ) {
            success
            message
            product {
                id
                code
                name
                masterIngredient {
                    id
                    name
                }
            }
        }
    }
`;

// ==============================================
// TRANSFERENCIAS ENTRE SUCURSALES (WarehouseTransfer) — requiere Company.usesMasterIngredients
// ==============================================
export const SEND_WAREHOUSE_TRANSFER = gql`
    mutation SendWarehouseTransfer(
        $fromWarehouseId: ID!
        $toWarehouseId: ID!
        $masterIngredientId: ID!
        $quantity: Float!
        $notes: String
    ) {
        sendWarehouseTransfer(
            fromWarehouseId: $fromWarehouseId
            toWarehouseId: $toWarehouseId
            masterIngredientId: $masterIngredientId
            quantity: $quantity
            notes: $notes
        ) {
            success
            message
            transfer {
                id
                status
                quantitySent
            }
        }
    }
`;

// Despacho batch con folio (Nota de Transferencia): crea la cabecera con folio
// "TR-XXXX" (correlativo por empresa) y todas las transferencias del envío en una
// sola mutación. El PDF de la nota se genera y descarga en el cliente con esos datos.
export const SEND_WAREHOUSE_TRANSFER_NOTE = gql`
    mutation SendWarehouseTransferNote(
        $fromWarehouseId: ID!
        $toWarehouseId: ID!
        $items: [TransferNoteItemInput!]!
        $motive: String
        $driverName: String
        $vehiclePlate: String
        $notes: String
    ) {
        sendWarehouseTransferNote(
            fromWarehouseId: $fromWarehouseId
            toWarehouseId: $toWarehouseId
            items: $items
            motive: $motive
            driverName: $driverName
            vehiclePlate: $vehiclePlate
            notes: $notes
        ) {
            success
            message
            folio
            note {
                id
                folio
                sentAt
            }
            results {
                masterIngredientId
                masterIngredientName
                success
                message
            }
        }
    }
`;

export const RECEIVE_WAREHOUSE_TRANSFER = gql`
    mutation ReceiveWarehouseTransfer($transferId: ID!, $quantityReceived: Float!, $notes: String) {
        receiveWarehouseTransfer(
            transferId: $transferId
            quantityReceived: $quantityReceived
            notes: $notes
        ) {
            success
            message
            transfer {
                id
                status
                quantitySent
                quantityReceived
                inNote {
                    id
                    folio
                }
            }
        }
    }
`;

export const CANCEL_WAREHOUSE_TRANSFER = gql`
    mutation CancelWarehouseTransfer($transferId: ID!, $reason: String) {
        cancelWarehouseTransfer(transferId: $transferId, reason: $reason) {
            success
            message
            transfer {
                id
                status
            }
        }
    }
`;

// ==============================================
// TRANSFERENCIAS ENTRE EMPRESAS DEL CONGLOMERADO — requiere Company.usesConglomerateTransfers
// ==============================================

// Despacho batch hacia una sucursal de OTRA empresa del conglomerado. No recibe
// almacén ni ingrediente maestro destino: eso lo decide la empresa receptora al
// recibir cada ítem (ver receiveConglomerateTransferItem).
export const SEND_CONGLOMERATE_TRANSFER = gql`
    mutation SendConglomerateTransfer(
        $toBranchId: ID!
        $items: [ConglomerateTransferItemInput!]!
        $fromWarehouseId: ID
        $motive: String
        $driverName: String
        $vehiclePlate: String
        $notes: String
    ) {
        sendConglomerateTransfer(
            toBranchId: $toBranchId
            items: $items
            fromWarehouseId: $fromWarehouseId
            motive: $motive
            driverName: $driverName
            vehiclePlate: $vehiclePlate
            notes: $notes
        ) {
            success
            message
            folio
            note {
                id
                folio
                sentAt
            }
            results {
                masterIngredientId
                masterIngredientName
                success
                message
            }
        }
    }
`;

// La empresa destino resuelve sola cuál de sus productos corresponde, usando la
// identidad del conglomerado que el ítem guardó al enviarse. Ya NO se mapea ningún
// ingrediente maestro al recibir (toMasterIngredientId quedó deprecado).
export const RECEIVE_CONGLOMERATE_TRANSFER_ITEM = gql`
    mutation ReceiveConglomerateTransferItem(
        $itemId: ID!
        $quantityReceived: Float!
        $warehouseId: ID
        $notes: String
    ) {
        receiveConglomerateTransferItem(
            itemId: $itemId
            quantityReceived: $quantityReceived
            warehouseId: $warehouseId
            notes: $notes
        ) {
            success
            message
            item {
                id
                status
                quantitySent
                quantityReceived
                inNote {
                    id
                    folio
                }
            }
        }
    }
`;

export const CANCEL_CONGLOMERATE_TRANSFER_ITEM = gql`
    mutation CancelConglomerateTransferItem($itemId: ID!, $reason: String) {
        cancelConglomerateTransferItem(itemId: $itemId, reason: $reason) {
            success
            message
            item {
                id
                status
            }
        }
    }
`;

// ==============================================
// CATÁLOGO DE IDENTIDAD DEL CONGLOMERADO (ConglomerateIngredient)
// Gobernanza estricta: solo administradores de la empresa master del conglomerado
// pueden crear/editar identidades y vincular/desvincular los maestros de cualquier
// empresa. El backend valida todo; estos documentos solo reflejan la UI.
// ==============================================
export const CREATE_CONGLOMERATE_INGREDIENT = gql`
    mutation CreateConglomerateIngredient(
        $name: String!
        $unitMeasure: String
        $masterIngredientIds: [ID]
    ) {
        createConglomerateIngredient(
            name: $name
            unitMeasure: $unitMeasure
            masterIngredientIds: $masterIngredientIds
        ) {
            success
            message
            ingredient {
                id
                name
                unitMeasure
                isActive
            }
        }
    }
`;

export const UPDATE_CONGLOMERATE_INGREDIENT = gql`
    mutation UpdateConglomerateIngredient(
        $conglomerateIngredientId: ID!
        $name: String
        $unitMeasure: String
        $isActive: Boolean
    ) {
        updateConglomerateIngredient(
            conglomerateIngredientId: $conglomerateIngredientId
            name: $name
            unitMeasure: $unitMeasure
            isActive: $isActive
        ) {
            success
            message
            ingredient {
                id
                name
                unitMeasure
                isActive
            }
        }
    }
`;

export const DELETE_CONGLOMERATE_INGREDIENT = gql`
    mutation DeleteConglomerateIngredient($conglomerateIngredientId: ID!) {
        deleteConglomerateIngredient(
            conglomerateIngredientId: $conglomerateIngredientId
        ) {
            success
            message
        }
    }
`;

export const LINK_MASTER_INGREDIENT_TO_CONGLOMERATE = gql`
    mutation LinkMasterIngredientToConglomerate(
        $masterIngredientId: ID!
        $conglomerateIngredientId: ID!
    ) {
        linkMasterIngredientToConglomerate(
            masterIngredientId: $masterIngredientId
            conglomerateIngredientId: $conglomerateIngredientId
        ) {
            success
            message
            masterIngredient {
                id
                name
                conglomerateIngredient {
                    id
                    name
                }
            }
        }
    }
`;

export const UNLINK_MASTER_INGREDIENT_FROM_CONGLOMERATE = gql`
    mutation UnlinkMasterIngredientFromConglomerate($masterIngredientId: ID!) {
        unlinkMasterIngredientFromConglomerate(
            masterIngredientId: $masterIngredientId
        ) {
            success
            message
            masterIngredient {
                id
                name
            }
        }
    }
`;

export const DISMISS_YAPE_RECEIPT = gql`
    mutation DismissYapeReceipt($receiptId: ID!, $dismissed: Boolean) {
        dismissYapeReceipt(receiptId: $receiptId, dismissed: $dismissed) {
            success
            message
        }
    }
`;

export const LINK_YAPE_RECEIPT = gql`
    mutation LinkYapeReceipt($receiptId: ID!, $paymentId: ID!) {
        linkYapeReceipt(receiptId: $receiptId, paymentId: $paymentId) {
            success
            message
        }
    }
`;

export const UNLINK_YAPE_DEVICE = gql`
    mutation UnlinkYapeDevice($deviceId: ID!) {
        unlinkYapeDevice(deviceId: $deviceId) {
            success
            message
        }
    }
`;
