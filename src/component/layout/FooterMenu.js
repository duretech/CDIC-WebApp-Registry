import React, { useState, useEffect, useMemo } from 'react'
import classes from '../../App.module.css'
import { Link, Redirect, useHistory } from "react-router-dom";
import BottomNavigation from '@material-ui/core/BottomNavigation';
import BottomNavigationAction from '@material-ui/core/BottomNavigationAction';
import PersonAddIcon from '@material-ui/icons/PersonAdd';
import DashboardIcon from '@material-ui/icons/Dashboard';
import FolderIcon from '@material-ui/icons/Folder';
import ListAltIcon from '@material-ui/icons/ListAlt';
import CalendarTodayIcon from '@material-ui/icons/CalendarToday';
import ChatIcon from '@material-ui/icons/Chat';
import MenuBookIcon from '@material-ui/icons/MenuBook';
//import { Configuration } from '../../assets/data/config'
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome'
import {
    faHome,
    faUserPlus,
    faSearch,
    faBullhorn,
    faFileAlt,
    faUsers,
    faFileInvoice,
    faEdit,
    faWifi,
    faCog,
    faSignOutAlt,
    faFileSignature,
    faUserFriends,
    faShareSquare,
    faPrescriptionBottle,
    faFlask,
    faPills,
    faMale,
    faRobot,
    faVideo,
    faEye,
    faFilePdf,
    faLanguage,
    faHdd,
    faExchangeAlt,
    faCalendar,
    faBook,
    faSitemap,
    faBuilding,
    faCubes,
    faToolbox,
    faChalkboardTeacher,
    faArrowRight,
    faHandsHelping,
    faQuestionCircle
} from "@fortawesome/free-solid-svg-icons";
import { withTranslation, Trans } from 'react-i18next';
import OfflineDb from '../../db'

const icons = {
    faHome,
    faUserPlus,
    faSearch,
    faBullhorn,
    faFileAlt,
    faUsers,
    faFileInvoice,
    faEdit,
    faWifi,
    faCog,
    faSignOutAlt,
    faFileSignature,
    faUserFriends,
    faShareSquare,
    faPrescriptionBottle,
    faFlask,
    faPills,
    faMale,
    faRobot,
    faVideo,
    faEye,
    faFilePdf,
    faLanguage,
    faHdd,
    faExchangeAlt,
    faCalendar,
    faBook,
    faSitemap,
    faBuilding,
    faCubes,
    faToolbox,
    faChalkboardTeacher,
    faArrowRight,
    faHandsHelping,
    faQuestionCircle
};

function sortRoleMenus(userRoleData) {
    if (!Array.isArray(userRoleData)) return [];
    const hasSortOrder = userRoleData.some(item => item.sortOrder !== undefined);
    if (!hasSortOrder) return userRoleData;

    const logoutItemIndex = userRoleData.findIndex(
        item => item.name?.toLowerCase() === "logout"
    );
    const logoutItem = logoutItemIndex !== -1 ? userRoleData[logoutItemIndex] : null;
    const withOrder = userRoleData.filter(item => item.sortOrder !== undefined && item !== logoutItem);
    const withoutOrder = userRoleData.filter(item => item.sortOrder === undefined && item !== logoutItem);
    withOrder.sort((a, b) => a.sortOrder - b.sortOrder);
    return [...withOrder, ...withoutOrder, ...(logoutItem ? [logoutItem] : [])];
}

function isHomeItem(item) {
    const name = item?.name?.toLowerCase();
    return name === "home" || name === "dashboard" || item?.path === "/layout/home";
}

function FooterMenu() {
    const [Configuration,setConfiguration] = useState(null);
    const [sessionUserBoValue, setSessionUserBoValue] = useState(null)
    const [programDetailsValue, setProgramDetailsValue] = useState(null)
    const [userrolename, setuserrolename] = React.useState(null);
    async function getConfig() {
        let configurations = await OfflineDb.getDataFromPouchDB('configurations')
        setConfiguration(configurations.data.configuration)

        let loginDetails = await OfflineDb.getDataFromPouchDB('loginDetails')
        setSessionUserBoValue(loginDetails.data)

        let programDetails = await OfflineDb.getDataFromPouchDB('programBoDetails')
        setProgramDetailsValue(programDetails)
    }
    useEffect(()=>{
        getConfig()
    },[])

    useEffect(() => {
        if (sessionUserBoValue != null) {
            /**SET USER ROLE */
            setuserrolename(sessionUserBoValue.userRoles?.[0]?.name || sessionUserBoValue.userRoles?.[0]?.displayName);
        }
    }, [sessionUserBoValue]);

    const footerItems = useMemo(() => {
        if (!userrolename || !programDetailsValue?.data) return [];

        const roleBasedArray = programDetailsValue?.data?.roleBasedArray?.[0];
        const userRoleData = sortRoleMenus(
            roleBasedArray?.[userrolename] ? roleBasedArray[userrolename] : []
        );

        const accessible = userRoleData.filter(
            (item) =>
                item.showMenu &&
                !item.userrole &&
                !item.disabled &&
                item.name?.toLowerCase() !== "logout" &&
                !isHomeItem(item)
        );

        const searchItem = accessible.find(
            (item) => item.name?.toLowerCase() === "search" || item.path === "/layout/search"
        );
        const firstItem = searchItem || accessible[0];

        const staticMenus = [
            ...(Configuration?.homepage?.footerMenuItems || []),
            ...(Configuration?.homepage?.menuItems || []),
            ...(Configuration?.sidebar?.menuItems || []),
        ];

        const withIcon = (item) => {
            if (!item) return null;
            if (item.iconClass) return item;
            const match = staticMenus.find(
                (menu) =>
                    menu.iconClass &&
                    (menu.name?.toLowerCase() === item.name?.toLowerCase() ||
                        (item.path && menu.path === item.path))
            );
            return match?.iconClass ? { ...item, iconClass: match.iconClass } : item;
        };

        const homeItem = {
            name: "Home",
            path: "/layout/home",
            iconClass: "dashboardmenubg",
        };

        return [withIcon(firstItem), homeItem].filter(Boolean);
    }, [userrolename, programDetailsValue, Configuration]);

    const renderIcon = (menuItems) => {
        if (menuItems.iconClass) {
            return <div className={menuItems.iconClass} />;
        }
        const iconDef = typeof menuItems.icon === "string" ? icons[menuItems.icon] : menuItems.icon;
        return iconDef ? <FontAwesomeIcon icon={iconDef} /> : null;
    };

    return (
        <div className="bottomnavbar">
            <BottomNavigation
                showLabels
                className={classes.root}
            >
                {footerItems.map((menuItems, index) => (
                    <Link key={index} className="anchorLink" to={menuItems.path || "/layout/home"}>
                        <p className="zero text-center bottomIcons">
                            {renderIcon(menuItems)}
                        </p>
                        <span className="MuiBottomNavigationAction-label MuiBottomNavigationAction-iconOnly" style={{ 'font-size': '0.75rem' }}>
                            <Trans>{menuItems.name}</Trans>
                        </span>
                    </Link>
                ))}
                {/* <Link className="anchorLink active" to="/addclientpagesecond">
                     <BottomNavigationAction label="Add Clients" icon={<PersonAddIcon />} />
                 </Link>

                 <Link className="anchorLink" to="/">
                     <BottomNavigationAction label="Dashboard" icon={<DashboardIcon />} />
                 </Link>

                 <Link className="anchorLink" to="/layout/cases">
                     <BottomNavigationAction label="My Clients" icon={<FolderIcon />} />
                 </Link>

                 <Link className="anchorLink" to="/mytaskspage">
                   <BottomNavigationAction label="My Tasks" icon={<ListAltIcon />} />
               </Link>
                 <Link className="anchorLink" to="/tutorialpage">
                     <BottomNavigationAction label="Tutorial" icon={<MenuBookIcon />} />
                 </Link>

                 <Link className="anchorLink" to="/chatpage">
                     <BottomNavigationAction label="Chat" icon={<ChatIcon />} />
                </Link> */}
            </BottomNavigation>
        </div>
    );
}

export default FooterMenu