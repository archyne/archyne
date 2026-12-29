// A small shop, with what the Structurizr importer has to work out: what a
// view shows is not written in the file, it follows from the model.
workspace "Bottega" "An online shop" {

    !const CLOUD "Example Cloud"

    model {
        customer = person "Customer" "Buys things."
        mail = softwareSystem "Mail Service" "Sends letters." "External"

        shop = softwareSystem "Shop" "Sells things." {
            web = container "Web Shop" "What customers see." "React" {
                url "https://example.com/shop"
            }
            api = container "Orders API" "Takes orders." "Node.js" {
                cart = component "Cart" "Holds what is chosen." "Module"
                checkout = component "Checkout" "Turns it into an order." "Module"
            }
            db = container "Orders" "Every order." "PostgreSQL" "Database"
        }

        customer -> web "Visits" "HTTPS"
        web -> cart "Fills"
        cart -> checkout "Hands over to"
        checkout -> db "Writes to" "SQL"
        checkout -> mail "Confirms through"
        mail -> customer "Writes to"

        live = deploymentEnvironment "Live" {
            deploymentNode "Customer's Computer" {
                containerInstance web
            }
            deploymentNode "${CLOUD}" "" "Region 1" {
                balancer = infrastructureNode "Load Balancer" "" "nginx"
                deploymentNode "Server" "" "Ubuntu" "" 4 {
                    apiLive = containerInstance api
                }
                deploymentNode "Database Server" {
                    containerInstance db
                }
                balancer -> apiLive "Passes on to"
            }
        }
    }

    views {
        systemContext shop "context" {
            include *
            autolayout
        }
        container shop "containers" {
            include *
            exclude "mail -> customer"
        }
        component api "components" {
            include *
        }
        dynamic api "buying" {
            title "Buying something"
            web -> cart "Adds a thing"
            cart -> checkout "Asks to pay"
            checkout -> db "Keeps the order"
            db -> checkout "Order number"
        }
        deployment shop live "live" {
            include *
        }
        styles {
            element "Database" {
                shape cylinder
            }
        }
    }
}
